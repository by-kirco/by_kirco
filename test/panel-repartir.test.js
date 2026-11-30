const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const repartir = require('../api/navidad/panel-repartir');
const { setSupabaseForTests, resetSupabaseForTests } = require('../api/navidad/_supabase');
const { setEnviaEmailForTests, resetEnviaEmailForTests, llamadasEmail } = require('../api/navidad/_resend');
const { setSesionForTests, resetSesionForTests } = require('../api/navidad/_auth');
const { createFakeSupabase, mockRes } = require('./helpers/fakeSupabase');

const enviados = [];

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

describe('panel-repartir', { concurrency: 1 }, () => {
  const prevEnv = process.env.VERCEL_ENV;
  const prevFecha = process.env.NAVIDAD_APERTURA_PRUEBAS;

  beforeEach(() => {
    enviados.length = 0;
    resetSupabaseForTests();
    resetEnviaEmailForTests();
    setSesionForTests({ id: 'panel', email: 'panel@example.com' });
    setEnviaEmailForTests(async (msg) => {
      enviados.push(msg);
      return { ok: true };
    });
    delete process.env.VERCEL_ENV;
    process.env.NAVIDAD_APERTURA_PRUEBAS = '2099-01-01T00:00:00.000Z';
  });

  afterEach(() => {
    resetSupabaseForTests();
    resetEnviaEmailForTests();
    resetSesionForTests();
    if (prevEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevEnv;
    if (prevFecha === undefined) delete process.env.NAVIDAD_APERTURA_PRUEBAS;
    else process.env.NAVIDAD_APERTURA_PRUEBAS = prevFecha;
  });

  function dia25() {
    process.env.NAVIDAD_APERTURA_PRUEBAS = '2000-01-01T00:00:00.000Z';
  }

  async function post(fake, body) {
    setSupabaseForTests(fake);
    const res = mockRes();
    await repartir({ method: 'POST', body: body || {}, headers: {} }, res);
    return res;
  }

  function sinAutoenvioNiDobles(cartas) {
    const vistos = new Set();
    for (const c of cartas) {
      if (!c.recibe_carta_id) continue;
      assert.notEqual(c.recibe_carta_id, c.id);
      assert.equal(vistos.has(c.recibe_carta_id), false);
      vistos.add(c.recibe_carta_id);
    }
  }

  it('nadie recibe su carta ni dos, y la de quien recibió una reserva entra como remitente', async () => {
    dia25();
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', token: 'tok-a', seudonimo: 'Ana', correo: 'ana@example.com', recibe_reserva_id: 'r1' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' }),
        carta({ id: 'c', token: 'tok-c', seudonimo: 'Ciro', correo: 'ciro@example.com' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    sinAutoenvioNiDobles(fake.tables.cartas);
    assert.ok(fake.tables.cartas.some((c) => c.recibe_carta_id === 'a'));
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').recibe_reserva_id, 'r1');
    const aCiro = enviados.find((m) => m.to === 'ciro@example.com');
    const aAna = enviados.find((m) => m.to === 'ana@example.com');
    assert.ok(aAna);
    assert.equal(aAna.html.includes('Y la tuya también ha llegado'), true);
    assert.ok(aCiro);
    assert.equal(aCiro.html.includes('Y la tuya también ha llegado'), false);
    assert.ok(res.body.cartasSinDestinatario.some((c) => c.id === 'c'));
  });

  it('un destino huérfano no para el reparto', async () => {
    dia25();
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', destino_carta_id: 'no-existe', correo: 'ana@example.com' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.emparejadas, 2);
    sinAutoenvioNiDobles(fake.tables.cartas);
  });

  it('antes del 25 no envía nada y cuenta pendientes', async () => {
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', correo: 'ana@example.com' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200);
    assert.equal(llamadasEmail(), 0);
    assert.equal(res.body.enviados, 0);
    assert.ok(res.body.enviosPendientes >= 2);
    assert.match(res.body.mensaje, /25\/12 00:00/);
    assert.ok(fake.tables.cartas.every((c) => c.enviada_25_at == null));
    assert.ok(fake.tables.cartas.every((c) => c.recibe_carta_id));
  });

  it('desde el 25 envía pendientes, incluidas las reservas, y marca enviada_25_at solo si fue bien', async () => {
    dia25();
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', recibe_reserva_id: 'r1', correo: 'ana@example.com' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.enviados, 2);
    assert.equal(res.body.fallidos, 0);
    assert.equal(res.body.enviosPendientes, 0);
    assert.ok(fake.tables.cartas.every((c) => c.enviada_25_at));
    assert.equal(llamadasEmail(), 2);
  });

  it('pulsar dos veces no reenvía', async () => {
    dia25();
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', correo: 'ana@example.com' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' })
      ]
    });
    const primera = await post(fake);
    assert.equal(primera.body.enviados, 2);
    const llamadas = llamadasEmail();
    const segunda = await post(fake);
    assert.equal(segunda.body.enviados, 0);
    assert.equal(llamadasEmail(), llamadas);
  });

  it('un fallo de envío deja la carta pendiente', async () => {
    dia25();
    resetEnviaEmailForTests();
    setEnviaEmailForTests(async () => ({ ok: false, error: 'fallo' }));
    const fake = createFakeSupabase({
      cartas: [carta({ id: 'a', recibe_reserva_id: 'r1' })]
    });
    const res = await post(fake);
    assert.equal(res.body.fallidos, 1);
    assert.equal(res.body.enviados, 0);
    assert.equal(res.body.enviosPendientes, 1);
    assert.equal(fake.tables.cartas[0].enviada_25_at, null);
  });

  it('sin sesión, el flag de prueba responde 401 y no envía', async () => {
    setSesionForTests(null);
    const fake = createFakeSupabase({
      cartas: [carta({ id: 'a', recibe_reserva_id: 'r1', correo: 'ana@example.com' })]
    });
    const res = await post(fake, { prueba: true });
    assert.equal(res.statusCode, 401);
    assert.equal(llamadasEmail(), 0);
    assert.equal(fake.tables.cartas[0].enviada_25_at, null);
  });

  it('con sesión y flag de prueba envía las ya emparejadas aunque no sea el 25', async () => {
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', recibe_reserva_id: 'r1', correo: 'ana@example.com', token: 'tok-a' }),
        carta({ id: 'b', correo: 'bea@example.com', token: 'tok-b' }),
        carta({ id: 'c', correo: 'ciro@example.com', token: 'tok-c' })
      ]
    });
    const res = await post(fake, { prueba: true });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.enviados, 1);
    assert.equal(res.body.fallidos, 0);
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0].to, 'ana@example.com');
    assert.match(enviados[0].html, /abrir\.html\?t=tok-a/);
    assert.ok(fake.tables.cartas.find((c) => c.id === 'a').enviada_25_at);
    assert.ok(fake.tables.cartas.filter((c) => c.id !== 'a').every((c) => c.enviada_25_at == null));
    assert.equal(res.body.errores.length, 0);
  });

  it('sin flag sigue sin enviar antes del 25', async () => {
    const fake = createFakeSupabase({
      cartas: [carta({ id: 'a', recibe_reserva_id: 'r1', correo: 'ana@example.com' })]
    });
    const res = await post(fake, {});
    assert.equal(res.statusCode, 200);
    assert.equal(llamadasEmail(), 0);
    assert.equal(res.body.enviados, 0);
    assert.match(res.body.mensaje, /25\/12 00:00/);
    assert.equal(fake.tables.cartas[0].enviada_25_at, null);
  });

  it('el flag devuelve el mensaje de Resend si el envío falla', async () => {
    resetEnviaEmailForTests();
    setEnviaEmailForTests(async () => ({ ok: false, error: 'Resend respondió 422' }));
    const fake = createFakeSupabase({
      cartas: [carta({ id: 'a', recibe_reserva_id: 'r1', correo: 'ana@example.com' })]
    });
    const res = await post(fake, { prueba: true });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.enviados, 0);
    assert.equal(res.body.fallidos, 1);
    assert.deepEqual(res.body.errores, ['Resend respondió 422']);
    assert.equal(fake.tables.cartas[0].enviada_25_at, null);
  });

  it('con menos de 2 cartas en el pool sigue enviando las reservas pendientes', async () => {
    dia25();
    const fake = createFakeSupabase({
      cartas: [carta({ id: 'a', recibe_reserva_id: 'r1', correo: 'ana@example.com' })]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.emparejadas, 0);
    assert.equal(res.body.enviados, 1);
    assert.ok(fake.tables.cartas[0].enviada_25_at);
    assert.equal(enviados[0].to, 'ana@example.com');
    assert.match(enviados[0].html, /abrir\.html\?t=tok-a/);
  });
});
