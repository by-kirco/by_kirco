const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../navidad/index.html'), 'utf8');

describe('landing de Navidad: aviso de buzón cerrado', () => {
  it('cuando cierra por plazo, recuerda la entrega del 25 a las 00:00', () => {
    assert.match(html, /Hemos cerrado el buzón/);
    assert.match(html, /Si has escrito tu carta, revisa tu correo el 25 a las 00:00\./);
    assert.doesNotMatch(html, /El buzón ya está cerrado/);
    assert.doesNotMatch(html, /Este año ya no se pueden escribir más cartas/);
  });

  it('cuando el buzón está lleno, conserva el aviso de aforo', () => {
    assert.match(html, /El buzón está lleno/);
    assert.match(html, /Este año ya no caben más cartas\. Gracias por querer escribir\./);
  });
});
