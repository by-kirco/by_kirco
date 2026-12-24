const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const asignar = require('../api/navidad/panel-asignar-reserva');
const { setSupabaseForTests, resetSupabaseForTests } = require('../api/navidad/_supabase');
const { setEnviaEmailForTests, resetEnviaEmailForTests, llamadasEmail } = require('../api/navidad/_resend');
const { setSesionForTests, resetSesionForTests } = require('../api/navidad/_auth');
const { createFakeSupabase, mockRes } = require('./helpers/fakeSupabase');

function carta(extra) {
  return Object.assign({
    id: 'c1',
    token: 'tok-1',
    seudonimo: 'Ana',
    correo: 'ana@example.com',
    estado: 'aprobada',
    recibe_carta_id: null,
    recibe_reserva_id: null,
    enviada_25_at: null
  }, extra);
}

describe('panel-asignar-reserva', { concurrency: 1 }, () => {
  beforeEach(() => {
    resetSupabaseForTests();
    resetEnviaEmailForTests();
    setSesionForTests({ id: 'panel', email: 'panel@example.com' });
    setEnviaEmailForTests(async () => {
      throw new Error('no se debe enviar correo al asignar');
    });
  });
  afterEach(() => {
    resetSupabaseForTests();
    resetEnviaEmailForTests();
    resetSesionForTests();
  });

  async function post(fake, body) {
    setSupabaseForTests(fake);
    const res = mockRes();
    await asignar({ method: 'POST', body, headers: {} }, res);
    return res;
  }

  it('no llama a enviaEmail y deja enviada_25_at en null', async () => {
    const fake = createFakeSupabase({
      cartas: [carta()],
      cartas_reserva: [{ id: 'r1', texto: 'una reserva', usada: false, usada_en_carta_id: null }]
    });
    const res = await post(fake, { id: 'c1', reservaId: 'r1' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.pendienteEnvio, true);
    assert.equal(res.body.id, 'c1');
    assert.equal(fake.tables.cartas[0].recibe_reserva_id, 'r1');
    assert.equal(fake.tables.cartas[0].enviada_25_at, null);
    assert.equal(fake.tables.cartas_reserva[0].usada, true);
    assert.equal(fake.tables.cartas_reserva[0].usada_en_carta_id, 'c1');
    assert.equal(llamadasEmail(), 0);
  });

  it('una segunda asignación de la misma reserva → 409', async () => {
    const fake = createFakeSupabase({
      cartas: [carta(), carta({ id: 'c2', token: 'tok-2', seudonimo: 'Luis', correo: 'luis@example.com' })],
      cartas_reserva: [{ id: 'r1', texto: 'una reserva', usada: false, usada_en_carta_id: null }]
    });
    const primera = await post(fake, { id: 'c1', reservaId: 'r1' });
    assert.equal(primera.statusCode, 200);
    const segunda = await post(fake, { id: 'c2', reservaId: 'r1' });
    assert.equal(segunda.statusCode, 409);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'c2').recibe_reserva_id, null);
    assert.equal(llamadasEmail(), 0);
  });

  it('asignar a una carta que ya tiene recibe_carta_id → 409', async () => {
    const fake = createFakeSupabase({
      cartas: [carta({ recibe_carta_id: 'otra' })],
      cartas_reserva: [{ id: 'r1', texto: 'una reserva', usada: false, usada_en_carta_id: null }]
    });
    const res = await post(fake, { id: 'c1', reservaId: 'r1' });
    assert.equal(res.statusCode, 409);
    assert.equal(fake.tables.cartas_reserva[0].usada, false);
    assert.equal(llamadasEmail(), 0);
  });

  it('si el índice único salta con 23505 responde 409', async () => {
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'c1', recibe_reserva_id: 'r1' }),
        carta({ id: 'c2', token: 'tok-2', seudonimo: 'Luis', correo: 'luis@example.com' })
      ],
      cartas_reserva: [{ id: 'r1', texto: 'una reserva', usada: false, usada_en_carta_id: null }]
    });
    const res = await post(fake, { id: 'c2', reservaId: 'r1' });
    assert.equal(res.statusCode, 409);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'c2').recibe_reserva_id, null);
  });
});
