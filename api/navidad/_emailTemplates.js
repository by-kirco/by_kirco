/* by_kirco · Navidad — plantillas de email, en tablas con estilos inline (compatibles con
   Gmail/Outlook/Apple Mail). Basadas en el diseño de Emails.dc.html / EmailRetirada.dc.html.
   Todo el texto que viene de quien participa se escapa para que no inyecte HTML. */

const { OBJETIVO_25 } = require('./_fechas');

const BASE = 'https://www.bykirco.com/navidad/assets';
const CALENDAR_URL = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Abre%20tu%20carta%20de%20by_kirco&dates=20261224T230000Z/20261224T233000Z&details=El%2025%20de%20diciembre%2C%20a%20las%2000%3A00%2C%20abre%20tu%20correo.%20bykirco.com';
const ICS_URL = 'https://www.bykirco.com/navidad/carta-by_kirco.ics';

function fechaMadrid(ms) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(ms));
}

function diasHastaEl25(ahora) {
  const hoy = fechaMadrid(ahora == null ? Date.now() : ahora);
  const objetivo = fechaMadrid(OBJETIVO_25);
  const [y1, m1, d1] = hoy.split('-').map(Number);
  const [y2, m2, d2] = objetivo.split('-').map(Number);
  return Math.max(0, Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000));
}

function textoCuentaAtras(ahora) {
  const n = diasHastaEl25(ahora);
  if (n <= 0) return 'Ya es 25 de diciembre';
  if (n === 1) return 'Falta 1 día para abrir tu carta';
  return 'Faltan ' + n + ' días para abrir tu carta';
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fondo(color) {
  return `background-color:${color};background-image:linear-gradient(${color},${color});`;
}

/* Solo Gmail móvil añade <u> delante del body. El blend deshace su inversión del
   texto claro. En el resto de clientes esas clases no tienen estilo. */
function textoClaro(html) {
  return `<div class="gmail-blend-screen"><div class="gmail-blend-difference">${html}</div></div>`;
}

function envoltorio(tituloHtml, cuerpoInteriorHtml, pieExtraHtml, fondoExterior) {
  // El azul es la tabla interior y acaba en recto. El pie verde sigue justo
  // después, sin ola. El fondo exterior es verde, salvo en el agradecimiento,
  // que pide un beige claro detrás de todo el correo.
  const exterior = fondoExterior || '#6F9C3E';
  const capa = fondo(exterior);
  const verde = fondo('#6F9C3E');
  const azul = fondo('#1D2657');
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<style>
:root { color-scheme: light only; }
u + .body .gmail-blend-screen { background:#000; mix-blend-mode:screen; }
u + .body .gmail-blend-difference { background:#000; mix-blend-mode:difference; }
</style>
</head>
<body class="body" bgcolor="${exterior}" style="margin:0;padding:0;${capa}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${exterior}" style="margin:0;padding:0;width:100%;${capa}">
<tr><td align="center" valign="top" bgcolor="${exterior}" style="${capa}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1D2657" style="width:100%;${azul}">
<tr><td align="center" valign="top" bgcolor="#1D2657" style="${azul}">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;font-family:'Courier New',monospace;color:#FFFFFF">
  <tr><td bgcolor="#1D2657" style="${azul}background-image:url('${BASE}/email/nieve_email.gif'),linear-gradient(#1D2657,#1D2657);background-repeat:repeat-y,no-repeat;background-position:top center,center;padding:40px 32px 28px" align="center">
    <img src="${BASE}/img/logo_blanco.png" width="84" alt="by_kirco" style="display:block;width:84px;height:auto;margin:0 auto 22px;border:0">
    ${textoClaro(`<h1 style="margin:0 0 24px;text-align:center;font-size:40px;line-height:1.2;color:#FFFFFF;font-family:'Courier New',monospace;font-weight:700">${tituloHtml}</h1>`)}
    ${cuerpoInteriorHtml}
  </td></tr>
</table>
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#6F9C3E" style="width:100%;${verde}">
<tr><td align="center" valign="top" bgcolor="#6F9C3E" style="${verde}">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;font-family:'Courier New',monospace;color:#FFFFFF">
  <tr><td bgcolor="#6F9C3E" style="padding:20px 32px 28px;${verde}" align="center">
    ${textoClaro(`<a href="https://www.bykirco.com" style="font-family:'Courier New',monospace;font-size:16px;color:#FFFFFF;text-decoration:none">www.bykirco.com</a>
    <p style="margin:10px 0 0;font-size:12px;color:#FFFFFF">
      Recibes este correo porque has escrito una carta en by_kirco.<br>
      Cómo cuidamos tus datos: <a href="https://www.bykirco.com/navidad/legal.html" style="color:#FFFA7D">bykirco.com/navidad/legal.html</a>
    </p>
    ${pieExtraHtml || ''}`)}
  </td></tr>
</table>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

function tarjeta(innerHtml) {
  const beige = fondo('#F7F1E3') + 'border-radius:20px;';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#F7F1E3" style="${beige}">
    <tr><td bgcolor="#F7F1E3" style="padding:26px 28px;color:#2E2B25;font-size:16px;line-height:1.6;font-family:'Courier New',monospace;${beige}">${innerHtml}</td></tr>
  </table>`;
}

function enlaceRespaldo(href) {
  return textoClaro(`<p style="margin:10px 0 0;text-align:center;font-size:13px;line-height:1.45;color:#FFFFFF">Si el botón no funciona, copia este enlace en tu navegador:<br><a href="${href}" style="color:#FFFA7D">${esc(href)}</a></p>`);
}

function boton(href, texto) {
  const amarillo = fondo('#FFFA7D');
  return `<a href="${href}" bgcolor="#FFFA7D" style="display:inline-block;margin-top:16px;padding:14px 32px;border-radius:999px;${amarillo}border:2px solid #2E2B25;color:#2E2B25;font-family:'Courier New',monospace;font-size:15px;text-decoration:none;text-transform:uppercase;letter-spacing:.03em">${texto}</a>`;
}

function plantillaAprobada({ seudonimo, ahora }) {
  const nombre = esc(seudonimo);
  const cuenta = textoCuentaAtras(ahora);
  const cuerpo = tarjeta(`
      <p style="margin:0 0 12px">Hola, ${nombre}:</p>
      <p style="margin:0 0 12px">Ya hemos leído tu carta y está lista para salir. 🎉</p>
      <p style="margin:0 0 12px">La guardo hasta el 25 de diciembre. Esa noche, a las 00:00, le llegará a alguien que no conoces, firmada con tu seudónimo.</p>
      <p style="margin:0 0 12px">Esa misma noche te llega la tuya, a este correo.</p>
      <p style="margin:0 0 4px">Kirco</p>
      <p style="margin:0;font-size:14px;color:#6b6557;${fondo('#F7F1E3')}">Escribo para ti sin conocerte.</p>
    `) + textoClaro(`<p style="margin:24px 0 0;text-align:center;font-size:22px;line-height:1.3;color:#FFFFFF;font-family:'Courier New',monospace">${esc(cuenta)}</p>
      <p style="margin:8px 0 0;text-align:center;font-size:16px;color:#FFFA7D;font-family:'Courier New',monospace">25 de diciembre · 00:00</p>`) +
    `<div align="center">${boton(CALENDAR_URL, 'Añadir al calendario')}</div>` +
    textoClaro(`<p style="margin:10px 0 0;text-align:center;font-size:13px;color:#FFFFFF"><a href="${ICS_URL}" style="color:#FFFA7D">Apple u Outlook (.ics)</a></p>`);
  return {
    subject: `${seudonimo}, tu carta ya está en nuestro buzón navideño 🎉`,
    html: envoltorio('Tu carta ya está<br>en el buzón', cuerpo)
  };
}

function plantillaRechazada({ seudonimo, motivo }) {
  const nombre = esc(seudonimo);
  const porque = esc(motivo || 'Hay algo en ella que no encaja con lo que cuidamos aquí.');
  const cuerpo = tarjeta(`
      <p style="margin:0 0 12px">Hola, ${nombre}:</p>
      <p style="margin:0 0 12px">Hemos leído tu carta y esta vez no podemos enviarla. ${porque}</p>
      <p style="margin:0 0 12px">Lamentablemente no podemos mandarte una carta el 25 de diciembre 😔: solo le llega a quien ha escrito una que cumple nuestras políticas.</p>
      <p style="margin:0 0 12px">Si quieres recibir una, escribe otra antes del 23 de diciembre a las 23:59 y que esta sí las cumpla.</p>
      <p style="margin:0 0 12px">Gracias por sentarte a escribir.</p>
      <p style="margin:0 0 4px">Kirco</p>
      <p style="margin:0;font-size:14px;color:#6b6557;${fondo('#F7F1E3')}">Escribo para ti sin conocerte.</p>
    `) + `<div align="center">${boton('https://www.bykirco.com/navidad/presentate.html', 'Escribir otra carta')}</div>`;
  return {
    subject: `${seudonimo}, esta vez tu carta no puede salir`,
    html: envoltorio('Esta carta<br>no puede salir', cuerpo)
  };
}

function plantillaEntrega({ seudonimo, enlaceCarta, bloqueSiAprobada }) {
  const nombre = esc(seudonimo);
  const extra = bloqueSiAprobada ? '<p style="margin:0 0 12px">Y la tuya también ha llegado esta noche a alguien.</p>' : '';
  const cuerpo = tarjeta(`
      <p style="margin:0 0 12px">Hola, ${nombre}:</p>
      <p style="margin:0 0 12px">Ya es 25. Alguien que no conoces te ha escrito una carta, y la tienes aquí:</p>
      <p style="margin:16px 0 12px">Ábrela cuando te apetezca, con calma.</p>
      ${extra}
      <p style="margin:0 0 4px">Kirco</p>
      <p style="margin:0;font-size:14px;color:#6b6557;${fondo('#F7F1E3')}">Escribo para ti sin conocerte.</p>
    `) + `<div align="center">${boton(enlaceCarta, 'Abrir mi carta')}</div>` + enlaceRespaldo(enlaceCarta);
  return {
    subject: `🎄 Feliz Navidad, ${seudonimo}. Alguien te ha escrito esto para ti 💌💚`,
    html: envoltorio('Alguien ha<br>pensado en ti', cuerpo)
  };
}

function plantillaNotaReenviada({ seudonimoAutor, textoNota, seudonimoFirma }) {
  const nombre = esc(seudonimoAutor);
  const nota = esc(textoNota);
  const firma = esc(seudonimoFirma);
  const tinta = `color:#2E2B25;${fondo('#F7F1E3')}`;
  const cuerpo = textoClaro(`<p style="margin:0 0 16px;text-align:center;color:#FFFFFF">Hola, ${nombre}: quien la recibió te ha dejado esto:</p>`) + `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#F7F1E3" style="background-color:#F7F1E3;background-image:repeating-linear-gradient(-45deg,#6F9C3E 0 12px,#F7F1E3 12px 20px,#FFAA4D 20px 32px,#F7F1E3 32px 40px);border-radius:20px">
      <tr><td bgcolor="#F7F1E3" style="padding:10px;background-color:#F7F1E3;background-image:repeating-linear-gradient(-45deg,#6F9C3E 0 12px,#F7F1E3 12px 20px,#FFAA4D 20px 32px,#F7F1E3 32px 40px);border-radius:20px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#F7F1E3" style="${fondo('#F7F1E3')}border-radius:20px">
          <tr><td bgcolor="#F7F1E3" style="padding:24px 26px;font-family:Georgia,serif;font-size:20px;line-height:1.5;${tinta}border-radius:20px">
            <p style="margin:0;${tinta}">${nota}</p>
            <p style="margin:8px 0 0;text-align:right;${tinta}">— ${firma}</p>
          </td></tr>
        </table>
      </td></tr>
    </table>`;
  return {
    subject: 'Alguien te da las gracias',
    html: envoltorio('Tu carta<br>ha llegado bien', cuerpo, '', '#F7F1E3')
  };
}

module.exports = { plantillaAprobada, plantillaRechazada, plantillaEntrega, plantillaNotaReenviada, textoCuentaAtras, diasHastaEl25, CALENDAR_URL, ICS_URL };
