const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const convertir = require('../api/navidad/panel-reserva-como-carta');
const { setSupabaseForTests, resetSupabaseForTests } = require('../api/navidad/_supabase');
const { setSesionForTests, resetSesionForTests } = require('../api/navidad/_auth');
const { createFakeSupabase, mockRes } = require('./helpers/fakeSupabase');

describe('panel-reserva-como-carta', { concurrency: 1 }, () => {
  beforeEach(() => {
    resetSupabaseForTests();
    setSesionForTests({ id: 'panel', email: 'panel@example.com' });
  });
  afterEach(() => {
    resetSupabaseForTests();
    resetSesionForTests();
  });

  function post(fake) {
    setSupabaseForTests(fake);
    const res = mockRes();
    const done = convertir({ method: 'POST', body: { reservaId: 'r1' }, headers: {} }, res);
    return { res, done };
  }

  it('un doble clic no crea dos cartas', async () => {
    const fake = createFakeSupabase({
      cartas_reserva: [{ id: 'r1', tema: 'calma', texto: 'texto de reserva bastante largo', usada: false, usada_en_carta_id: null }]
    });
    const primera = post(fake);
    const segunda = post(fake);
    await Promise.all([primera.done, segunda.done]);
    const codigos = [primera.res.statusCode, segunda.res.statusCode].sort();
    assert.deepEqual(codigos, [200, 409]);
    assert.equal(fake.tables.cartas.length, 1);
    assert.equal(fake.tables.cartas_reserva[0].usada, true);
    assert.equal(fake.tables.cartas_reserva[0].usada_en_carta_id, fake.tables.cartas[0].id);

    const tercera = post(fake);
    await tercera.done;
    assert.equal(tercera.res.statusCode, 409);
    assert.equal(fake.tables.cartas.length, 1);
  });
});
