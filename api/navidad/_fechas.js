/* by_kirco · Navidad — cuándo se puede abrir y enviar una carta.
   25/12/2026 a las 00:00 en Europa/Madrid (CET, UTC+1) = 24/12/2026 23:00 UTC.

   Para probar en local o en un deploy de preview se puede adelantar o retrasar esa
   fecha con la variable NAVIDAD_APERTURA_PRUEBAS (una fecha ISO, por ejemplo
   2026-12-25T00:00:00+01:00). Solo se lee si VERCEL_ENV no es "production".
   En producción se ignora siempre, aunque exista.
   No crear esa variable en Vercel desde aquí: si hace falta en Preview, se pone a mano. */

const OBJETIVO_25 = Date.UTC(2026, 11, 24, 23, 0, 0);

function objetivoEfectivo() {
  if (process.env.VERCEL_ENV !== 'production') {
    const raw = process.env.NAVIDAD_APERTURA_PRUEBAS;
    if (raw) {
      const t = Date.parse(String(raw));
      if (!Number.isNaN(t)) return t;
    }
  }
  return OBJETIVO_25;
}

function ahoraEsDia25() {
  return Date.now() >= objetivoEfectivo();
}

module.exports = { OBJETIVO_25, objetivoEfectivo, ahoraEsDia25 };
