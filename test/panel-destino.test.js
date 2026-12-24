const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const destino = require('../api/navidad/panel-accion');
const { setSupabaseForTests, resetSupabaseForTests, llamadasSupabase } = require('../api/navidad/_supabase');
const { setSesionForTests, resetSesionForTests } = require('../api/navidad/_auth');
const { createFakeSupabase, mockRes } = require('./helpers/fakeSupabase');

function carta(extra) {
  return Object.assign({
    id: 'a',
    token: 'tok-a',
    seudonimo: 'Ana',
    correo: 'ana@example.com',
    estado: 'aprobada',
    destino_carta_id: null,
    recibe_carta_id: null,
    recibe_reserva_id: null,
    enviada_25_at: null
  }, extra);
}

describe('panel-destino', { concurrency: 1 }, () => {
  beforeEach(() => {
    resetSupabaseForTests();
    setSesionForTests({ id: 'panel', email: 'panel@example.com' });
  });
  afterEach(() => {
    resetSupabaseForTests();
    resetSesionForTests();
  });

  async function post(fake, body) {
    if (fake) setSupabaseForTests(fake);
    const res = mockRes();
    await destino({ method: 'POST', body: Object.assign({ accion: 'destino' }, body), headers: {} }, res);
    return res;
  }

  function base() {
    return createFakeSupabase({
      cartas: [
        carta({ id: 'a', seudonimo: 'Ana' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' }),
        carta({ id: 'c', token: 'tok-c', seudonimo: 'Ciro', correo: 'ciro@example.com' })
      ]
    });
  }

  it('sin sesión no guarda nada', async () => {
    setSesionForTests(null);
    const fake = base();
    const antes = llamadasSupabase();
    const res = await post(fake, { id: 'a', destinoId: 'b' });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, 'No autorizada.');
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').destino_carta_id, null);
    assert.equal(llamadasSupabase(), antes);
  });

  it('guarda un destino, lo cambia y lo devuelve al azar', async () => {
    const fake = base();
    const alta = await post(fake, { id: 'a', destinoId: 'b' });
    assert.equal(alta.statusCode, 200, JSON.stringify(alta.body));
    assert.equal(alta.body.destinoId, 'b');
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').destino_carta_id, 'b');

    const cambio = await post(fake, { id: 'a', destinoId: 'c' });
    assert.equal(cambio.statusCode, 200, JSON.stringify(cambio.body));
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').destino_carta_id, 'c');

    const azar = await post(fake, { id: 'a', destinoId: null });
    assert.equal(azar.statusCode, 200);
    assert.equal(azar.body.destinoId, null);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').destino_carta_id, null);

    const vacio = await post(fake, { id: 'a', destinoId: '' });
    assert.equal(vacio.statusCode, 200);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').destino_carta_id, null);
  });

  it('rechaza autoasignación, colisión, no aprobada, ya repartida y con reserva', async () => {
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea' }),
        carta({ id: 'c', token: 'tok-c', seudonimo: 'Ciro', destino_carta_id: 'b' }),
        carta({ id: 'p', token: 'tok-p', seudonimo: 'Paz', estado: 'pendiente' }),
        carta({ id: 'r', token: 'tok-r', seudonimo: 'Río', recibe_carta_id: 'b' }),
        carta({ id: 's', token: 'tok-s', seudonimo: 'Sol', recibe_reserva_id: 'res-1' }),
        carta({ id: 't', token: 'tok-t', seudonimo: 'Teo' })
      ]
    });

    const self = await post(fake, { id: 'a', destinoId: 'a' });
    assert.equal(self.statusCode, 409);
    assert.match(self.body.error, /quien la escribe/);

    const choque = await post(fake, { id: 'a', destinoId: 'b' });
    assert.equal(choque.statusCode, 409);
    assert.match(choque.body.error, /destino de otra carta/);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').destino_carta_id, null);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'c').destino_carta_id, 'b');

    const pendiente = await post(fake, { id: 'p', destinoId: 't' });
    assert.equal(pendiente.statusCode, 409);
    assert.match(pendiente.body.error, /no está aprobada/);

    const haciaPendiente = await post(fake, { id: 'a', destinoId: 'p' });
    assert.equal(haciaPendiente.statusCode, 409);

    const repartida = await post(fake, { id: 'r', destinoId: 't' });
    assert.equal(repartida.statusCode, 409);
    assert.match(repartida.body.error, /repartida/);

    const conReserva = await post(fake, { id: 's', destinoId: 't' });
    assert.equal(conReserva.statusCode, 409);
    assert.match(conReserva.body.error, /reserva/);

    const haciaRepartida = await post(fake, { id: 'a', destinoId: 'r' });
    assert.equal(haciaRepartida.statusCode, 409);
    assert.match(haciaRepartida.body.error, /ya tiene una carta/);

    const haciaReserva = await post(fake, { id: 'a', destinoId: 's' });
    assert.equal(haciaReserva.statusCode, 409);
    assert.match(haciaReserva.body.error, /ya tiene una carta/);

    const fantasma = await post(fake, { id: 'no', destinoId: 't' });
    assert.equal(fantasma.statusCode, 404);

    const destinoFantasma = await post(fake, { id: 'a', destinoId: 'nadie' });
    assert.equal(destinoFantasma.statusCode, 404);

    const dada = await post(fake, { id: 'b', destinoId: 't' });
    assert.equal(dada.statusCode, 409);
    assert.match(dada.body.error, /repartida/);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'b').destino_carta_id, null);
  });

  it('puede volver a guardar el mismo destino y no choca consigo mismo', async () => {
    const fake = base();
    fake.tables.cartas.find((c) => c.id === 'a').destino_carta_id = 'b';
    const res = await post(fake, { id: 'a', destinoId: 'b' });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').destino_carta_id, 'b');
  });
});
