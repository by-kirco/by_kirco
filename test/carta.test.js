const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const carta = require('../api/navidad/carta');
const filtro = require('../api/navidad/_filtro');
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

describe('carta.js', { concurrency: 1 }, () => {
  let ahora;
  beforeEach(() => {
    resetSupabaseForTests();
    ahora = Date.now;
    Date.now = () => Date.parse('2026-11-29T12:00:00Z');
  });
  afterEach(() => {
    Date.now = ahora;
    resetSupabaseForTests();
  });

  async function post(body, fake) {
    if (fake) setSupabaseForTests(fake);
    const res = mockRes();
    await carta({ method: 'POST', body }, res);
    return res;
  }

  it('seudónimo vacío o solo espacios → 422 y no llama a Supabase', async () => {
    for (const seudonimo of ['', '   ']) {
      resetSupabaseForTests();
      const res = await post(cuerpo({ seudonimo }));
      assert.equal(res.statusCode, 422);
      assert.equal(res.body.error, 'Escribe tu nombre o seudónimo.');
      assert.equal(llamadasSupabase(), 0);
    }
  });

  it('seudónimo de 41 caracteres → 422 y no llama a Supabase', async () => {
    const res = await post(cuerpo({ seudonimo: 'a'.repeat(41) }));
    assert.equal(res.statusCode, 422);
    assert.match(res.body.error, /40/);
    assert.equal(llamadasSupabase(), 0);
  });

  it('saludo vacío o "hola" → 422 y no llama a Supabase', async () => {
    for (const saludo of ['', 'hola']) {
      resetSupabaseForTests();
      const res = await post(cuerpo({ saludo }));
      assert.equal(res.statusCode, 422);
      assert.equal(res.body.error, 'Elige cómo quieres que te saluden: Querido, Querida u Otro.');
      assert.equal(llamadasSupabase(), 0);
    }
  });

  it('más de 3000 caracteres → 422 y no llama a Supabase', async () => {
    const res = await post(cuerpo({ texto: 'a'.repeat(3001) }));
    assert.equal(res.statusCode, 422);
    assert.match(res.body.error, /demasiado larga/);
    assert.equal(llamadasSupabase(), 0);
  });

  it('querido, querida y otro se guardan; neutro se guarda como otro', async () => {
    const casos = [
      ['querido', 'querido'],
      ['querida', 'querida'],
      ['otro', 'otro'],
      ['neutro', 'otro']
    ];
    for (const [saludo, esperado] of casos) {
      const fake = createFakeSupabase();
      const res = await post(cuerpo({ saludo, correo: `${saludo}@example.com` }), fake);
      assert.equal(res.statusCode, 201, JSON.stringify(res.body));
      assert.equal(fake.tables.cartas.length, 1);
      assert.equal(fake.tables.cartas[0].saludo, esperado);
      assert.equal(fake.tables.cartas[0].seudonimo, 'Ana');
      assert.equal(fake.tables.cartas[0].consiente_redes, false);
      assert.ok(llamadasSupabase() > 0);
    }
  });

  it('consiente_redes es false por defecto y true solo si llega true estricto', async () => {
    const casos = [
      [{}, false],
      [{ consiente_redes: false }, false],
      [{ consiente_redes: 'true' }, false],
      [{ consiente_redes: 1 }, false],
      [{ consiente_redes: null }, false],
      [{ consiente_redes: true }, true]
    ];
    for (const [extra, esperado] of casos) {
      const fake = createFakeSupabase();
      const res = await post(cuerpo(extra), fake);
      assert.equal(res.statusCode, 201, JSON.stringify(res.body));
      assert.equal(fake.tables.cartas.length, 1);
      assert.equal(fake.tables.cartas[0].consiente_redes, esperado);
      assert.equal(fake.tables.cartas[0].seudonimo, 'Ana');
      assert.equal(fake.tables.cartas[0].estado, 'pendiente');
      assert.equal(fake.tables.cartas[0].saludo, 'querido');
    }
  });

  it('antes de 2026-12-24T13:00:00Z admite la carta', async () => {
    Date.now = () => Date.parse('2026-12-24T12:59:59Z');
    const fake = createFakeSupabase();
    const res = await post(cuerpo(), fake);
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    assert.equal(fake.tables.cartas.length, 1);
  });

  it('en el instante 2026-12-24T13:00:00Z todavía admite la carta', async () => {
    Date.now = () => Date.parse('2026-12-24T13:00:00Z');
    const fake = createFakeSupabase();
    const res = await post(cuerpo(), fake);
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    assert.equal(fake.tables.cartas.length, 1);
  });

  it('después de 2026-12-24T13:00:00Z rechaza con 403 y no llama a Supabase', async () => {
    Date.now = () => Date.parse('2026-12-24T13:00:01Z');
    const res = await post(cuerpo());
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.error, 'El plazo para escribir ha terminado.');
    assert.equal(llamadasSupabase(), 0);
  });

  it('una palabra de la lista del filtro no rechaza la carta ni el seudónimo', async () => {
    const texto = 'Hoy te escribo desde el banco, sin prisa. gilipollas. Quiero que leas esto con calma y que te llegue entero.';
    assert.equal(filtro.revisa(texto).ok, false);
    assert.equal(filtro.revisa('gilipollas').ok, false);
    assert.ok(texto.length >= 80);
    const fake = createFakeSupabase();
    const res = await post(cuerpo({ texto, seudonimo: 'gilipollas' }), fake);
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    assert.equal(fake.tables.cartas.length, 1);
    assert.equal(fake.tables.cartas[0].seudonimo, 'gilipollas');
    assert.match(fake.tables.cartas[0].texto, /gilipollas/);
  });
});
