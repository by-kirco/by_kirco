const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const repartir = require('../api/navidad/panel-repartir');
const abierta = require('../api/navidad/carta-abierta');
const { setSupabaseForTests, resetSupabaseForTests } = require('../api/navidad/_supabase');
const { setEnviaEmailForTests, resetEnviaEmailForTests, llamadasEmail } = require('../api/navidad/_resend');
const { setSesionForTests, resetSesionForTests } = require('../api/navidad/_auth');
const { OBJETIVO_25, objetivoEfectivo } = require('../api/navidad/_fechas');
const { createFakeSupabase, mockRes } = require('./helpers/fakeSupabase');

const SCHEDULED_AT_25 = '2026-12-24T23:00:00Z';

function scheduledAtEsperado() {
  const iso = new Date(objetivoEfectivo()).toISOString();
  return iso.endsWith('.000Z') ? iso.slice(0, -5) + 'Z' : iso;
}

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
    repartir.setPausaMsForTests(0);
  });

  afterEach(() => {
    resetSupabaseForTests();
    resetEnviaEmailForTests();
    resetSesionForTests();
    repartir.resetPausaMsForTests();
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
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').recibe_reserva_id, 'r1');
    assert.equal(res.body.emparejadas, 2);
    assert.ok(fake.tables.cartas.find((c) => c.id === 'b').recibe_carta_id);
    assert.ok(fake.tables.cartas.find((c) => c.id === 'c').recibe_carta_id);
    assert.equal(res.body.cartasSinDestinatario.length, 1);
    assert.equal(res.body.sinCarta.length, 0);
    const aAna = enviados.find((m) => m.to === 'ana@example.com');
    assert.ok(aAna);
    const sinEnviar = res.body.cartasSinDestinatario[0].id;
    for (const m of enviados) {
      const quien = fake.tables.cartas.find((c) => c.correo === m.to);
      const entrego = quien.id !== sinEnviar;
      assert.equal(m.html.includes('Y la tuya también ha llegado'), entrego);
    }
  });

  it('quien tiene reserva sigue pudiendo ser remitente cuando es la única pareja posible', async () => {
    dia25();
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', token: 'tok-a', seudonimo: 'Ana', correo: 'ana@example.com', recibe_reserva_id: 'r1', texto: 'carta de ana' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com', texto: 'carta de bea' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    sinAutoenvioNiDobles(fake.tables.cartas);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'b').recibe_carta_id, 'a');
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').recibe_carta_id, null);
    const aAna = enviados.find((m) => m.to === 'ana@example.com');
    const aBea = enviados.find((m) => m.to === 'bea@example.com');
    assert.match(aAna.html, /abrir\.html\?t=tok-a/);
    assert.equal(aAna.html.includes('Y la tuya también ha llegado'), true);
    assert.match(aBea.html, /abrir\.html\?t=tok-b/);
    assert.equal(aBea.html.includes('Y la tuya también ha llegado'), false);
    assert.deepEqual(res.body.cartasSinDestinatario.map((c) => c.id), ['b']);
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

  it('en producción, antes del 25 programa para 2026-12-24T23:00:00Z', async () => {
    process.env.VERCEL_ENV = 'production';
    delete process.env.NAVIDAD_APERTURA_PRUEBAS;
    const ahora = Date.now;
    Date.now = () => Date.parse('2026-12-24T20:00:00Z');
    try {
      const fake = createFakeSupabase({
        cartas: [
          carta({ id: 'a', correo: 'ana@example.com' }),
          carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' })
        ]
      });
      const res = await post(fake);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.programado, true);
      assert.equal(SCHEDULED_AT_25, new Date(OBJETIVO_25).toISOString().replace('.000Z', 'Z'));
      assert.equal(llamadasEmail(), 2);
      assert.ok(enviados.every((m) => m.scheduledAt === SCHEDULED_AT_25));
      assert.ok(fake.tables.cartas.every((c) => c.enviada_25_at));
    } finally {
      Date.now = ahora;
    }
  });

  it('antes del 25 programa los correos en Resend y marca enviada_25_at', async () => {
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', correo: 'ana@example.com' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200);
    assert.equal(llamadasEmail(), 2);
    assert.equal(res.body.enviados, 2);
    assert.equal(res.body.enviosPendientes, 0);
    assert.equal(res.body.programado, true);
    assert.equal(res.body.mensaje, 'Los correos quedaron programados en Resend para el 25/12 a las 00:00.');
    assert.ok(enviados.every((m) => m.scheduledAt === scheduledAtEsperado()));
    assert.ok(fake.tables.cartas.every((c) => c.enviada_25_at));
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
    assert.equal(res.body.programado, false);
    assert.equal(res.body.mensaje, undefined);
    assert.ok(enviados.every((m) => m.scheduledAt == null));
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

  it('antes del 25, pulsar dos veces no vuelve a programar', async () => {
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', correo: 'ana@example.com' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com' })
      ]
    });
    const primera = await post(fake);
    assert.equal(primera.body.enviados, 2);
    assert.ok(enviados.every((m) => m.scheduledAt === scheduledAtEsperado()));
    const llamadas = llamadasEmail();
    const segunda = await post(fake);
    assert.equal(segunda.body.enviados, 0);
    assert.equal(llamadasEmail(), llamadas);
  });

  it('antes del 25, un fallo al programar deja la carta pendiente', async () => {
    resetEnviaEmailForTests();
    setEnviaEmailForTests(async () => ({ ok: false, error: 'fallo' }));
    const fake = createFakeSupabase({
      cartas: [carta({ id: 'a', recibe_reserva_id: 'r1' })]
    });
    const res = await post(fake);
    assert.equal(res.body.programado, true);
    assert.equal(res.body.fallidos, 1);
    assert.equal(res.body.enviados, 0);
    assert.equal(res.body.enviosPendientes, 1);
    assert.equal(fake.tables.cartas[0].enviada_25_at, null);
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

  it('respeta la cadena manual A→B→C y el 25 manda a cada quien la carta de quien le tocó', async () => {
    dia25();
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', token: 'tok-a', seudonimo: 'Ana', correo: 'ana@example.com', destino_carta_id: 'b', texto: 'texto de ana', saludo: 'querido' }),
        carta({ id: 'b', token: 'tok-b', seudonimo: 'Bea', correo: 'bea@example.com', destino_carta_id: 'c', texto: 'texto de bea', saludo: 'querida' }),
        carta({ id: 'c', token: 'tok-c', seudonimo: 'Ciro', correo: 'ciro@example.com', destino_carta_id: 'a', texto: 'texto de ciro', saludo: 'otro' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    sinAutoenvioNiDobles(fake.tables.cartas);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'b').recibe_carta_id, 'a');
    assert.equal(fake.tables.cartas.find((c) => c.id === 'c').recibe_carta_id, 'b');
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').recibe_carta_id, 'c');
    assert.equal(res.body.emparejadas, 3);
    assert.equal(res.body.enviados, 3);
    assert.deepEqual(res.body.cartasSinDestinatario, []);
    const porCorreo = Object.fromEntries(enviados.map((m) => [m.to, m]));
    assert.match(porCorreo['bea@example.com'].html, /abrir\.html\?t=tok-b/);
    assert.match(porCorreo['ciro@example.com'].html, /abrir\.html\?t=tok-c/);
    assert.match(porCorreo['ana@example.com'].html, /abrir\.html\?t=tok-a/);
    assert.match(porCorreo['bea@example.com'].subject, /Bea/);
    assert.equal(porCorreo['ana@example.com'].html.includes('Y la tuya también ha llegado'), true);

    const abiertaRes = mockRes();
    await abierta({ method: 'GET', query: { t: 'tok-b' } }, abiertaRes);
    assert.equal(abiertaRes.statusCode, 200);
    assert.equal(abiertaRes.body.estado, 'abierta');
    assert.equal(abiertaRes.body.texto, 'texto de ana');
    assert.equal(abiertaRes.body.firma, 'Ana');
    assert.ok(enviados.every((m) => m.scheduledAt == null));
  });

  it('con un ciclo manual de dos, la carta que queda sola no se autoasigna', async () => {
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', destino_carta_id: 'b' }),
        carta({ id: 'b', token: 'tok-b', destino_carta_id: 'a', correo: 'bea@example.com' }),
        carta({ id: 'c', token: 'tok-c', correo: 'ciro@example.com' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    sinAutoenvioNiDobles(fake.tables.cartas);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'b').recibe_carta_id, 'a');
    assert.equal(fake.tables.cartas.find((c) => c.id === 'a').recibe_carta_id, 'b');
    assert.equal(fake.tables.cartas.find((c) => c.id === 'c').recibe_carta_id, null);
    assert.deepEqual(res.body.cartasSinDestinatario.map((c) => c.id), ['c']);
    assert.deepEqual(res.body.sinCarta.map((c) => c.id), ['c']);
    assert.equal(llamadasEmail(), 2);
    assert.ok(enviados.every((m) => m.scheduledAt === scheduledAtEsperado()));
    assert.equal(fake.tables.cartas.find((c) => c.id === 'c').enviada_25_at, null);
  });

  it('un destino manual y el resto al azar no se pisan', async () => {
    const fake = createFakeSupabase({
      cartas: [
        carta({ id: 'a', destino_carta_id: 'c' }),
        carta({ id: 'b', token: 'tok-b' }),
        carta({ id: 'c', token: 'tok-c' }),
        carta({ id: 'd', token: 'tok-d' })
      ]
    });
    const res = await post(fake);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    sinAutoenvioNiDobles(fake.tables.cartas);
    assert.equal(fake.tables.cartas.find((c) => c.id === 'c').recibe_carta_id, 'a');
    assert.equal(res.body.emparejadas, 4);
    assert.equal(res.body.cartasSinDestinatario.length, 0);
  });

  it('varias barajas al azar siguen sin autoasignaciones ni colisiones', async () => {
    for (let n = 0; n < 25; n++) {
      const ids = ['a', 'b', 'c', 'd', 'e'];
      const fake = createFakeSupabase({
        cartas: ids.map((id) => carta({ id, token: `tok-${id}`, correo: `${id}@example.com`, seudonimo: id }))
      });
      const res = await post(fake);
      assert.equal(res.statusCode, 200);
      sinAutoenvioNiDobles(fake.tables.cartas);
      assert.equal(res.body.emparejadas, 5);
      assert.equal(fake.tables.cartas.filter((c) => c.recibe_carta_id).length, 5);
    }
  });
});
