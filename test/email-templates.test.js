const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  plantillaAprobada,
  plantillaRechazada,
  plantillaEntrega,
  plantillaNotaReenviada,
  textoCuentaAtras,
  diasHastaEl25,
  CALENDAR_URL,
  ICS_URL
} = require('../api/navidad/_emailTemplates');

const GOOGLE = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Abre%20tu%20carta%20de%20by_kirco&dates=20261224T230000Z/20261224T233000Z';

function tieneCalendario(html) {
  return /calendar\.google\.com/.test(html) || /\.ics/.test(html);
}

function cierraTablaAntesDe(html, apertura, marca) {
  const re = /<\/?table\b[^>]*>/gi;
  re.lastIndex = apertura;
  let depth = 0;
  let cierre = -1;
  let m;
  while ((m = re.exec(html))) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) {
      cierre = m.index;
      break;
    }
  }
  return cierre !== -1 && cierre < html.indexOf(marca);
}

describe('plantillas de correo', () => {
  it('la de aprobación menciona el 25 y lleva Google Calendar e .ics, sin datos personales', () => {
    const p = plantillaAprobada({ seudonimo: 'Alex', ahora: Date.parse('2026-11-30T11:00:00Z') });
    assert.match(p.subject, /Alex/);
    assert.match(p.html, /25 de diciembre/);
    assert.match(p.html, /00:00/);
    assert.match(p.html, /Añadir al calendario/);
    assert.ok(p.html.includes(GOOGLE), 'falta el enlace de Google Calendar con el título y la hora en UTC');
    assert.ok(p.html.includes(ICS_URL), 'falta el enlace al .ics alojado');
    assert.match(p.html, /Apple u Outlook \(\.ics\)/);
    assert.doesNotMatch(p.html, /Llega%20tu%20carta%20de%20un%20desconocido/);
    const trozoCalendario = p.html.slice(
      p.html.indexOf('calendar.google.com'),
      p.html.indexOf('"', p.html.indexOf('calendar.google.com'))
    );
    assert.doesNotMatch(trozoCalendario, /Alex/i);
    assert.doesNotMatch(trozoCalendario, /@/);
  });

  it('la URL de Google Calendar tiene dates en UTC, text y details codificados', () => {
    const u = new URL(CALENDAR_URL);
    assert.equal(u.origin + u.pathname, 'https://calendar.google.com/calendar/render');
    assert.equal(u.searchParams.get('action'), 'TEMPLATE');
    assert.equal(u.searchParams.get('text'), 'Abre tu carta de by_kirco');
    assert.equal(u.searchParams.get('dates'), '20261224T230000Z/20261224T233000Z');
    assert.equal(u.searchParams.get('details'), 'El 25 de diciembre, a las 00:00, abre tu correo. bykirco.com');
    assert.match(CALENDAR_URL, /text=Abre%20tu%20carta%20de%20by_kirco/);
    assert.match(CALENDAR_URL, /details=El%2025%20de%20diciembre%2C%20a%20las%2000%3A00%2C%20abre%20tu%20correo\.%20bykirco\.com/);
    const p = plantillaAprobada({ seudonimo: 'Alex' });
    assert.ok(p.html.includes(CALENDAR_URL));
  });

  it('el .ics es un VCALENDAR válido, en CRLF, con el evento del 25 a las 00:00 en Madrid', () => {
    const raw = fs.readFileSync(path.join(__dirname, '../navidad/carta-by_kirco.ics'));
    assert.ok(raw.includes(Buffer.from('\r\n')), 'el .ics tiene que usar CRLF');
    const text = raw.toString('utf8');
    assert.match(text, /^BEGIN:VCALENDAR\r\n/);
    assert.match(text, /\r\nBEGIN:VEVENT\r\n/);
    assert.match(text, /\r\nEND:VEVENT\r\n/);
    assert.match(text, /\r\nEND:VCALENDAR\r\n?$/);
    assert.match(text, /\r\nUID:carta-2026@bykirco.com\r\n/);
    assert.match(text, /\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/);
    assert.match(text, /\r\nDTSTART:20261224T230000Z\r\n/);
    assert.match(text, /\r\nDTEND:20261224T233000Z\r\n/);
    assert.match(text, /\r\nSUMMARY:Abre tu carta de by_kirco\r\n/);
    const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
    const icsHeaders = (vercel.headers || []).find((h) => h.source === '/navidad/carta-by_kirco.ics');
    assert.ok(icsHeaders, 'falta la regla de headers en vercel.json');
    const tipo = (icsHeaders.headers || []).find((h) => h.key === 'Content-Type');
    assert.ok(tipo && tipo.value.startsWith('text/calendar'), tipo && tipo.value);
  });

  it('cuenta los días en hora de Madrid y usa un texto adecuado si faltan 1 o 0', () => {
    // 30 nov 2026 12:00 Madrid = 11:00 UTC → 25 días
    assert.equal(diasHastaEl25(Date.parse('2026-11-30T11:00:00Z')), 25);
    assert.equal(textoCuentaAtras(Date.parse('2026-11-30T11:00:00Z')), 'Faltan 25 días para abrir tu carta');
    // justo antes de medianoche del 30 todavía es el 30 en Madrid (23:30 Madrid = 22:30 UTC)
    assert.equal(diasHastaEl25(Date.parse('2026-11-30T22:30:00Z')), 25);
    // 24 dic 2026 10:00 Madrid = 09:00 UTC
    assert.equal(diasHastaEl25(Date.parse('2026-12-24T09:00:00Z')), 1);
    assert.equal(textoCuentaAtras(Date.parse('2026-12-24T09:00:00Z')), 'Falta 1 día para abrir tu carta');
    // 25 dic 2026 00:00 Madrid = 24 dic 23:00 UTC
    assert.equal(diasHastaEl25(Date.parse('2026-12-24T23:00:00Z')), 0);
    assert.equal(textoCuentaAtras(Date.parse('2026-12-24T23:00:00Z')), 'Ya es 25 de diciembre');
    // 26 dic
    assert.equal(diasHastaEl25(Date.parse('2026-12-26T10:00:00+01:00')), 0);
    assert.equal(textoCuentaAtras(Date.parse('2026-12-26T10:00:00+01:00')), 'Ya es 25 de diciembre');

    const enNov = plantillaAprobada({ seudonimo: 'Alex', ahora: Date.parse('2026-11-30T11:00:00Z') });
    assert.match(enNov.html, /Faltan 25 días para abrir tu carta/);
    assert.match(enNov.html, /25 de diciembre · 00:00/);
    const enVispera = plantillaAprobada({ seudonimo: 'Alex', ahora: Date.parse('2026-12-24T09:00:00Z') });
    assert.match(enVispera.html, /Falta 1 día para abrir tu carta/);
    const enEl25 = plantillaAprobada({ seudonimo: 'Alex', ahora: Date.parse('2026-12-24T23:00:00Z') });
    assert.match(enEl25.html, /Ya es 25 de diciembre/);
  });


  function todasLasPlantillas() {
    return [
      plantillaAprobada({ seudonimo: 'Alex' }),
      plantillaRechazada({ seudonimo: 'Alex', motivo: 'Motivo de prueba.' }),
      plantillaEntrega({
        seudonimo: 'Alex',
        enlaceCarta: 'https://www.bykirco.com/navidad/abrir.html?t=ejemplo',
        bloqueSiAprobada: true
      }),
      plantillaNotaReenviada({
        seudonimoAutor: 'Alex',
        textoNota: 'Gracias.',
        seudonimoFirma: 'Otra'
      })
    ];
  }

  it('todas las plantillas piden color-scheme light', () => {
    for (const p of todasLasPlantillas()) {
      assert.match(p.html, /<meta name="color-scheme" content="light only">/);
      assert.match(p.html, /<meta name="supported-color-schemes" content="light">/);
      assert.match(p.html, /color-scheme:\s*light only/);
      assert.match(p.html, /u \+ \.body \.gmail-blend-screen \{ background:#000; mix-blend-mode:screen; \}/);
      assert.match(p.html, /u \+ \.body \.gmail-blend-difference \{ background:#000; mix-blend-mode:difference; \}/);
    }
  });

  it('el fondo exterior es beige claro, el último bloque es el pie y el azul va dentro', () => {
    for (const p of todasLasPlantillas()) {
      assert.match(p.html, /<body[^>]*bgcolor="#F7F1E3"/);
      assert.match(p.html, /<body[^>]*background-color:#F7F1E3/);
      assert.match(p.html, /<body[^>]*linear-gradient\(#F7F1E3,#F7F1E3\)/);
      assert.doesNotMatch(p.html, /<body[^>]*#6F9C3E/);
      const tablas = [...p.html.matchAll(/<table\b[^>]*\bbgcolor="#([0-9A-Fa-f]{6})"/g)];
      assert.ok(tablas.length >= 3);
      assert.equal(tablas[0][1].toUpperCase(), 'F7F1E3');
      const tagExterior = p.html.slice(tablas[0].index, p.html.indexOf('>', tablas[0].index));
      assert.match(tagExterior, /background-color:#F7F1E3/);
      assert.match(tagExterior, /linear-gradient\(#F7F1E3,#F7F1E3\)/);
      assert.equal(tablas[tablas.length - 1][1].toUpperCase(), '6F9C3E');
      const abreAzul = p.html.lastIndexOf('<table', p.html.indexOf('bgcolor="#1D2657"'));
      const pieTexto = p.html.indexOf('>www.bykirco.com</a>');
      assert.ok(abreAzul > tablas[0].index, 'el bloque azul va dentro de la tabla exterior beige');
      assert.ok(pieTexto > abreAzul, 'el pie va después del bloque azul');
      assert.ok(cierraTablaAntesDe(p.html, abreAzul, '>www.bykirco.com</a>'), 'el azul se cierra antes del pie');
      const pie = p.html.slice(tablas[tablas.length - 1].index);
      assert.match(pie, />www\.bykirco\.com<\/a>/);
      assert.match(pie, /padding:20px 32px 28px/);
      assert.doesNotMatch(pie, /#1D2657/);
      assert.doesNotMatch(pie, /ola_email/);
      assert.doesNotMatch(p.html, /ola_email/);
      assert.doesNotMatch(p.html.slice(pieTexto), /#1D2657/);
      assert.doesNotMatch(p.html, /min-height|height:\s*100%/);
      assert.match(p.html, /name="color-scheme" content="light only"/);
      assert.match(p.html, /name="supported-color-schemes" content="light"/);
      assert.match(p.html, /color-scheme:\s*light only/);
      assert.match(p.html, /linear-gradient\(#6F9C3E,#6F9C3E\)/);
      assert.match(p.html, /linear-gradient\(#1D2657,#1D2657\)/);
      assert.match(p.html, /gmail-blend-screen/);
      assert.match(p.html, /u \+ \.body/);
      assert.match(p.html, /Cómo cuido tus datos\. <a href="https:\/\/www\.bykirco\.com\/navidad\/legal\.html"[^>]*>Mira mi política aquí<\/a>/);
    }
  });

  it('la de entrega es un solo bloque beige y el botón queda fuera, sobre el azul', () => {
    const enlace = 'https://www.bykirco.com/navidad/abrir.html?t=ejemplo';
    const p = plantillaEntrega({
      seudonimo: 'Alex',
      enlaceCarta: enlace,
      bloqueSiAprobada: true
    });
    const beige = (p.html.match(/<table\b[^>]*>/g) || []).filter((tag) => /#F7F1E3/.test(tag) && /border-radius:20px/.test(tag));
    assert.equal(beige.length, 1);
    assert.match(p.html, /border-radius:20px/);
    const desdeSaludo = p.html.slice(p.html.indexOf('Hola, Alex:'));
    const bloque = desdeSaludo.slice(0, desdeSaludo.indexOf('</table>'));
    assert.match(bloque, /Ya es 25/);
    assert.match(bloque, /Ábrela cuando te apetezca/);
    assert.match(bloque, /Kirco/);
    assert.match(bloque, /Escribo para ti sin conocerte/);
    assert.match(bloque, /linear-gradient\(#F7F1E3,#F7F1E3\)/);
    assert.doesNotMatch(bloque, /Abrir mi carta/);
    assert.doesNotMatch(bloque, /Si el botón no funciona/);
    const despues = p.html.slice(p.html.indexOf('</table>', p.html.indexOf('Hola, Alex:')));
    assert.match(despues, /Abrir mi carta/);
    assert.match(despues, /linear-gradient\(#FFFA7D,#FFFA7D\)/);
    assert.ok(despues.indexOf('Si el botón no funciona') > despues.indexOf('Abrir mi carta'));
    assert.match(despues, /gmail-blend-screen/);
    assert.match(despues, /color:#FFFFFF/);
    assert.match(despues, /color:#FFFA7D/);
    assert.match(despues, /abrir\.html\?t=ejemplo/);
    assert.match(p.html, /Y la tuya también ha llegado/);
  });

  it('el agradecimiento lleva fondo beige claro detrás y la nota protegida', () => {
    const p = plantillaNotaReenviada({
      seudonimoAutor: 'Alex',
      textoNota: 'Gracias por la carta.',
      seudonimoFirma: 'Otra'
    });
    assert.match(p.html, /<body[^>]*bgcolor="#F7F1E3"/);
    assert.match(p.html, /<body[^>]*background-color:#F7F1E3/);
    assert.match(p.html, /<body[^>]*linear-gradient\(#F7F1E3,#F7F1E3\)/);
    const tablas = [...p.html.matchAll(/<table\b[^>]*\bbgcolor="#([0-9A-Fa-f]{6})"/g)];
    assert.equal(tablas[0][1].toUpperCase(), 'F7F1E3');
    const tagExterior = p.html.slice(tablas[0].index, p.html.indexOf('>', tablas[0].index));
    assert.match(tagExterior, /background-color:#F7F1E3/);
    assert.match(tagExterior, /linear-gradient\(#F7F1E3,#F7F1E3\)/);
    assert.equal(tablas[tablas.length - 1][1].toUpperCase(), '6F9C3E');
    assert.match(p.html, /border-radius:20px/);
    assert.match(p.html, /Hola, Alex: quien la recibió te ha dejado esto:/);
    assert.match(p.html, /Gracias por la carta\./);
    assert.match(p.html, /— Otra/);
    assert.match(p.html, /color:#2E2B25/);
    assert.match(p.html, /linear-gradient\(#1D2657,#1D2657\)/);
    assert.match(p.html, /gmail-blend-screen/);
  });

  it('la de rechazo, la de entrega y la de la nota no llevan calendario ni cuenta atrás', () => {
    const rechazo = plantillaRechazada({ seudonimo: 'Alex', motivo: 'Motivo de prueba.' });
    const entrega = plantillaEntrega({
      seudonimo: 'Alex',
      enlaceCarta: 'https://www.bykirco.com/navidad/abrir.html?t=ejemplo',
      bloqueSiAprobada: true
    });
    const nota = plantillaNotaReenviada({
      seudonimoAutor: 'Alex',
      textoNota: 'Gracias.',
      seudonimoFirma: 'Otra'
    });
    for (const p of [rechazo, entrega, nota]) {
      assert.equal(tieneCalendario(p.html), false);
      assert.doesNotMatch(p.html, /Añadir al calendario/);
      assert.doesNotMatch(p.html, /Faltan \d+ días para abrir tu carta/);
    }
  });
});
