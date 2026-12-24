const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const carta = require('../api/navidad/carta');
const estado = require('../api/navidad/estado');
const nota = require('../api/navidad/nota');
const abierta = require('../api/navidad/carta-abierta');
const { setSupabaseForTests, resetSupabaseForTests, llamadasSupabase } = require('../api/navidad/_supabase');
const { createFakeSupabase, mockRes } = require('./helpers/fakeSupabase');

const TEXTO = 'a'.repeat(100);

function cuerpo(extra) {
  return Object.assign({
    acepto_18: true,
    seudonimo: 'Ana',
    saludo: 'querido',
    correo: 'ana@example.com',
    texto: TEXTO
  }, extra);
}

describe('preview demo', { concurrency: 1 }, () => {
  const prevEnv = process.env.VERCEL_ENV;
  let ahora;
  beforeEach(() => {
    resetSupabaseForTests();
    delete process.env.VERCEL_ENV;
    ahora = Date.now;
    Date.now = () => Date.parse('2026-11-29T12:00:00Z');
  });
  afterEach(() => {
    Date.now = ahora;
    resetSupabaseForTests();
    if (prevEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevEnv;
  });

  it('carta en preview valida igual, no llama a Supabase y responde demo', async () => {
    process.env.VERCEL_ENV = 'preview';
    const malo = mockRes();
    await carta({ method: 'POST', body: cuerpo({ texto: 'corto' }) }, malo);
    assert.equal(malo.statusCode, 422);
    assert.equal(llamadasSupabase(), 0);

    const res = mockRes();
    await carta({ method: 'POST', body: cuerpo() }, res);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { ok: true, demo: true, id: 'demo', token: 'demo' });
    assert.equal(llamadasSupabase(), 0);
  });

  it('carta fuera de preview sigue guardando en Supabase', async () => {
    process.env.VERCEL_ENV = 'production';
    const fake = createFakeSupabase();
    setSupabaseForTests(fake);
    const res = mockRes();
    await carta({ method: 'POST', body: cuerpo() }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.demo, undefined);
    assert.equal(fake.tables.cartas.length, 1);
    assert.ok(llamadasSupabase() > 0);
  });

  it('estado en preview está abierto y no llama a Supabase', async () => {
    process.env.VERCEL_ENV = 'preview';
    const res = mockRes();
    await estado({ method: 'GET' }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.escritas, 0);
    assert.equal(res.body.total, 100);
    assert.equal(res.body.cerrado, false);
    assert.equal(res.body.cerradoPorLimite, false);
    assert.equal(res.body.cerradoPorPlazo, false);
    assert.deepEqual(res.body.bolsa, []);
    assert.equal(res.headers['Cache-Control'], 'no-store');
    assert.equal(llamadasSupabase(), 0);
  });

  it('nota y carta abierta en preview no llaman a Supabase', async () => {
    process.env.VERCEL_ENV = 'preview';
    const vacia = mockRes();
    await nota({ method: 'POST', body: { token: 'tok', texto: '' } }, vacia);
    assert.equal(vacia.statusCode, 422);
    assert.equal(llamadasSupabase(), 0);

    const notaRes = mockRes();
    await nota({ method: 'POST', body: { token: 'tok', texto: 'gracias por la carta' } }, notaRes);
    assert.equal(notaRes.statusCode, 201);
    assert.deepEqual(notaRes.body, { ok: true, demo: true });

    const sinToken = mockRes();
    await abierta({ method: 'GET', query: {} }, sinToken);
    assert.equal(sinToken.statusCode, 404);

    const abiertaRes = mockRes();
    await abierta({ method: 'GET', query: { t: 'cualquiera' } }, abiertaRes);
    assert.equal(abiertaRes.statusCode, 200);
    assert.equal(abiertaRes.body.estado, 'antes');
    assert.equal(typeof abiertaRes.body.objetivo, 'string');
    assert.equal(llamadasSupabase(), 0);
  });
});
