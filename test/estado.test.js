const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const estado = require('../api/navidad/estado');
const { setSupabaseForTests, resetSupabaseForTests } = require('../api/navidad/_supabase');
const { createFakeSupabase, mockRes } = require('./helpers/fakeSupabase');

describe('estado.js plazo', { concurrency: 1 }, () => {
  const prevEnv = process.env.VERCEL_ENV;
  let ahora;

  beforeEach(() => {
    resetSupabaseForTests();
    delete process.env.VERCEL_ENV;
    ahora = Date.now;
  });

  afterEach(() => {
    Date.now = ahora;
    resetSupabaseForTests();
    if (prevEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevEnv;
  });

  async function get() {
    setSupabaseForTests(createFakeSupabase({
      cartas: [{ id: 'c1', estado: 'pendiente', seudonimo: 'Ana', saludo: 'querido' }]
    }));
    const res = mockRes();
    await estado({ method: 'GET' }, res);
    return res;
  }

  it('antes de 2026-12-24T13:00:00Z el buzón sigue abierto', async () => {
    Date.now = () => Date.parse('2026-12-24T12:59:59Z');
    const res = await get();
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.escritas, 1);
    assert.equal(res.body.cerradoPorPlazo, false);
    assert.equal(res.body.cerrado, false);
  });

  it('en el instante 2026-12-24T13:00:00Z el buzón sigue abierto', async () => {
    Date.now = () => Date.parse('2026-12-24T13:00:00Z');
    const res = await get();
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.escritas, 1);
    assert.equal(res.body.cerradoPorPlazo, false);
    assert.equal(res.body.cerrado, false);
  });

  it('después de 2026-12-24T13:00:00Z cierra por plazo', async () => {
    Date.now = () => Date.parse('2026-12-24T13:00:01Z');
    const res = await get();
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.escritas, 1);
    assert.equal(res.body.cerradoPorPlazo, true);
    assert.equal(res.body.cerrado, true);
  });
});
