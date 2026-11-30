const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { firmar, envolverLineas, altoCarta } = require('../navidad/js/carta-jpg.js');

describe('carta JPG', () => {
  it('firma con raya y seudónimo, y Kirco si falta', () => {
    assert.equal(firmar('Saly'), '— Saly');
    assert.equal(firmar('  lyra  '), '— lyra');
    assert.equal(firmar(''), '— Kirco');
    assert.equal(firmar(null), '— Kirco');
  });

  it('envuelve el texto respetando saltos y palabras largas', () => {
    const medir = (s) => s.length;
    assert.deepEqual(envolverLineas('hola mundo', medir, 20), ['hola mundo']);
    assert.deepEqual(envolverLineas('hola mundo', medir, 6), ['hola', 'mundo']);
    assert.deepEqual(envolverLineas('uno\n\ndos', medir, 20), ['uno', '', 'dos']);
    const trozos = envolverLineas('supercalifragilistico', medir, 5);
    assert.ok(trozos.length > 1);
    assert.equal(trozos.join(''), 'supercalifragilistico');
  });

  it('crece de alto con una carta de 3000 caracteres', () => {
    const texto = ('Palabra de prueba para una carta larga. ').repeat(80).slice(0, 3000);
    assert.equal(texto.length, 3000);
    const medir = (s) => s.length * 11;
    const lineas = envolverLineas(texto, medir, 480);
    assert.ok(lineas.length > 40);
    const corto = altoCarta(3);
    const largo = altoCarta(lineas.length);
    assert.ok(largo > corto);
    assert.ok(largo > 2000);
  });
});

describe('abrir.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '../navidad/abrir.html'), 'utf8');

  it('la carta en pantalla usa el estilo del sobre y no muestra la etiqueta de saludo', () => {
    assert.match(html, /id="p-saludo"/);
    assert.match(html, /class="correo-aereo/);
    assert.match(html, /class="pautado"/);
    assert.doesNotMatch(html, /Su saludo y su nombre/i);
    assert.doesNotMatch(html, /hueco-saludo/);
    assert.match(html, /saludoCarta/);
    assert.match(html, /data-k-pie/);
    assert.match(html, /class="k-pie"/);
    assert.doesNotMatch(html, /data-nieve="si"/);
  });

  it('Guardar mi carta genera un JPG y no llama a window.print', () => {
    assert.match(html, /KCartaJpg\.guardar/);
    assert.match(html, /carta-jpg\.js/);
    assert.doesNotMatch(html, /window\.print/);
  });
});
