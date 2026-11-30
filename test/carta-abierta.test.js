const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const abierta = require('../api/navidad/carta-abierta');
const { setSupabaseForTests, resetSupabaseForTests } = require('../api/navidad/_supabase');
const { createFakeSupabase, mockRes } = require('./helpers/fakeSupabase');

function base(extra) {
  return Object.assign({
    id: 'mia',
    token: 'tok',
    seudonimo: 'Ana',
    saludo: 'otro',
    estado: 'aprobada',
    recibe_carta_id: null,
    recibe_reserva_id: null,
    abierta_at: null
  }, extra);
}

describe('carta-abierta', { concurrency: 1 }, () => {
  const prevEnv = process.env.VERCEL_ENV;
  const prevFecha = process.env.NAVIDAD_APERTURA_PRUEBAS;

  beforeEach(() => {
    resetSupabaseForTests();
    delete process.env.VERCEL_ENV;
  });
  afterEach(() => {
    resetSupabaseForTests();
    if (prevEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevEnv;
    if (prevFecha === undefined) delete process.env.NAVIDAD_APERTURA_PRUEBAS;
    else process.env.NAVIDAD_APERTURA_PRUEBAS = prevFecha;
  });

  async function get(fake) {
    setSupabaseForTests(fake);
    const res = mockRes();
    await abierta({ method: 'GET', query: { t: 'tok' } }, res);
    return res;
  }

  it('antes del 25, con reserva o con carta asignada, responde antes y no marca abierta_at', async () => {
    process.env.NAVIDAD_APERTURA_PRUEBAS = '2099-01-01T00:00:00.000Z';
    const conReserva = createFakeSupabase({
      cartas: [base({ recibe_reserva_id: 'r1' })],
      cartas_reserva: [{ id: 'r1', texto: 'texto de la reserva', usada: true }]
    });
    const resReserva = await get(conReserva);
    assert.equal(resReserva.statusCode, 200);
    assert.equal(resReserva.body.estado, 'antes');
    assert.equal(resReserva.headers['Cache-Control'], 'no-store');
    assert.equal(conReserva.tables.cartas[0].abierta_at, null);
    assert.equal(conReserva.calls.some((c) => c.op === 'update'), false);
    assert.equal(conReserva.calls.some((c) => c.table === 'cartas_reserva'), false);

    const conCarta = createFakeSupabase({
      cartas: [
        base({ recibe_carta_id: 'autor' }),
        { id: 'autor', seudonimo: 'Luis', texto: 'su carta', estado: 'aprobada' }
      ]
    });
    const resCarta = await get(conCarta);
    assert.equal(resCarta.body.estado, 'antes');
    assert.equal(conCarta.tables.cartas[0].abierta_at, null);
    assert.equal(conCarta.calls.some((c) => c.op === 'update'), false);
  });

  it('antes del 25 abre la carta si el correo de entrega ya salió', async () => {
    process.env.NAVIDAD_APERTURA_PRUEBAS = '2099-01-01T00:00:00.000Z';
    const fake = createFakeSupabase({
      cartas: [
        base({ recibe_carta_id: 'autor', enviada_25_at: '2026-11-30T17:47:00.000Z' }),
        { id: 'autor', seudonimo: 'Luis', texto: 'su carta de prueba', estado: 'aprobada' }
      ],
      notas: []
    });
    const res = await get(fake);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.estado, 'abierta');
    assert.equal(res.body.texto, 'su carta de prueba');
    assert.equal(res.body.firma, 'Luis');
    assert.ok(fake.tables.cartas[0].abierta_at);
  });

  it('desde el 25 responde abierta', async () => {
    process.env.NAVIDAD_APERTURA_PRUEBAS = '2000-01-01T00:00:00.000Z';
    const fake = createFakeSupabase({
      cartas: [
        base({ recibe_carta_id: 'autor' }),
        { id: 'autor', seudonimo: 'Luis', texto: 'su carta larga', estado: 'aprobada' }
      ],
      notas: []
    });
    const res = await get(fake);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.estado, 'abierta');
    assert.equal(res.body.saludoCarta, 'Hola, Ana:');
    assert.equal(res.body.texto, 'su carta larga');
    assert.equal(res.body.firma, 'Luis');
    assert.ok(fake.tables.cartas[0].abierta_at);
  });

  it('el saludo de la carta usa querido, querida u hola según el campo, con el seudónimo de quien recibe', async () => {
    process.env.NAVIDAD_APERTURA_PRUEBAS = '2000-01-01T00:00:00.000Z';
    const autor = { id: 'autor', seudonimo: 'Saly', texto: 'te escribo', estado: 'aprobada' };
    for (const [saludo, esperado] of [
      ['querido', 'Querido Luis:'],
      ['querida', 'Querida Ana:'],
      ['otro', 'Hola, lyra:']
    ]) {
      const nombre = esperado.split(' ').pop().replace(':', '');
      const fake = createFakeSupabase({
        cartas: [base({ seudonimo: nombre, saludo, recibe_carta_id: 'autor' }), autor],
        notas: []
      });
      const res = await get(fake);
      assert.equal(res.body.saludoCarta, esperado);
      assert.equal(res.body.firma, 'Saly');
    }
  });
});
