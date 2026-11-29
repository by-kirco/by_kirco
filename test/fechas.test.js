const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { OBJETIVO_25, objetivoEfectivo, ahoraEsDia25 } = require('../api/navidad/_fechas');

describe('fechas', { concurrency: 1 }, () => {
  const prevEnv = process.env.VERCEL_ENV;
  const prevFecha = process.env.NAVIDAD_APERTURA_PRUEBAS;

  beforeEach(() => {
    delete process.env.VERCEL_ENV;
    delete process.env.NAVIDAD_APERTURA_PRUEBAS;
  });

  afterEach(() => {
    if (prevEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevEnv;
    if (prevFecha === undefined) delete process.env.NAVIDAD_APERTURA_PRUEBAS;
    else process.env.NAVIDAD_APERTURA_PRUEBAS = prevFecha;
  });

  it('en producción ignora NAVIDAD_APERTURA_PRUEBAS', () => {
    process.env.VERCEL_ENV = 'production';
    process.env.NAVIDAD_APERTURA_PRUEBAS = '2000-01-01T00:00:00.000Z';
    assert.equal(objetivoEfectivo(), OBJETIVO_25);
  });

  it('fuera de producción usa la fecha de prueba', () => {
    process.env.VERCEL_ENV = 'preview';
    process.env.NAVIDAD_APERTURA_PRUEBAS = '2000-01-01T00:00:00.000Z';
    assert.equal(objetivoEfectivo(), Date.parse('2000-01-01T00:00:00.000Z'));
    assert.equal(ahoraEsDia25(), true);
  });

  it('una fecha inválida no cambia el objetivo', () => {
    process.env.NAVIDAD_APERTURA_PRUEBAS = 'no-es-una-fecha';
    assert.equal(objetivoEfectivo(), OBJETIVO_25);
  });
});
