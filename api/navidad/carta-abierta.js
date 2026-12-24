/* GET /api/navidad/carta-abierta?t={token}
   Página pública /navidad/abrir.html. Nunca expone correos ni datos de otras cartas:
   solo lo mínimo para mostrar la carta recibida (si ya hay una asignada) a quien tiene el token. */
const { getSupabase } = require('./_supabase');
const { objetivoEfectivo, ahoraEsDia25 } = require('./_fechas');

function saludoCarta(saludo, seudonimo) {
  const nombre = seudonimo || 'alguien';
  if (saludo === 'querido') return `Querido ${nombre}:`;
  if (saludo === 'querida') return `Querida ${nombre}:`;
  return `Hola, ${nombre}:`;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const token = String((req.query && req.query.t) || '').trim();
  if (!token) return res.status(404).json({ estado: 'no_encontrada' });

  /* Antes del 25 la página pública espera este estado. En preview no hay carta que abrir. */
  if (process.env.VERCEL_ENV === 'preview') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ estado: 'antes', objetivo: new Date(objetivoEfectivo()).toISOString() });
  }

  try {
    const supabase = getSupabase();

    // recibe_reserva_id es una columna nueva: si este proyecto de Supabase todavía no la tiene,
    // se repite la consulta sin ella en vez de romper la página (nadie podrá abrir una carta de
    // reserva hasta entonces, pero las cartas normales siguen funcionando).
    let d;
    {
      const r = await supabase.from('cartas').select('id, seudonimo, saludo, estado, recibe_carta_id, recibe_reserva_id, abierta_at, enviada_25_at').eq('token', token).maybeSingle();
      if (r.error && String(r.error.message || '').includes('enviada_25_at')) {
        console.error('carta-abierta.js: enviada_25_at no disponible', r.error.message);
        const r2 = await supabase.from('cartas').select('id, seudonimo, saludo, estado, recibe_carta_id, recibe_reserva_id, abierta_at').eq('token', token).maybeSingle();
        if (r2.error && String(r2.error.message || '').includes('recibe_reserva_id')) {
          const r3 = await supabase.from('cartas').select('id, seudonimo, saludo, estado, recibe_carta_id, abierta_at').eq('token', token).maybeSingle();
          if (r3.error) throw r3.error;
          d = r3.data ? Object.assign({ recibe_reserva_id: null, enviada_25_at: null }, r3.data) : null;
        } else {
          if (r2.error) throw r2.error;
          d = r2.data ? Object.assign({ enviada_25_at: null }, r2.data) : null;
        }
      } else if (r.error && String(r.error.message || '').includes('recibe_reserva_id')) {
        console.error('carta-abierta.js: recibe_reserva_id no disponible (¿falta aplicar schema.sql?)', r.error.message);
        const r2 = await supabase.from('cartas').select('id, seudonimo, saludo, estado, recibe_carta_id, abierta_at, enviada_25_at').eq('token', token).maybeSingle();
        if (r2.error && String(r2.error.message || '').includes('enviada_25_at')) {
          const r3 = await supabase.from('cartas').select('id, seudonimo, saludo, estado, recibe_carta_id, abierta_at').eq('token', token).maybeSingle();
          if (r3.error) throw r3.error;
          d = r3.data ? Object.assign({ recibe_reserva_id: null, enviada_25_at: null }, r3.data) : null;
        } else {
          if (r2.error) throw r2.error;
          d = r2.data ? Object.assign({ recibe_reserva_id: null }, r2.data) : null;
        }
      } else {
        if (r.error) throw r.error;
        d = r.data;
      }
    }
    if (!d) return res.status(404).json({ estado: 'no_encontrada' });

    /* Antes del 25 la carta no se abre: enviada_25_at puede significar solo
       que el correo quedó programado en Resend, no que ya haya llegado. */
    if (!ahoraEsDia25()) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ estado: 'antes', objetivo: new Date(objetivoEfectivo()).toISOString() });
    }

    if (!d.recibe_carta_id && !d.recibe_reserva_id) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ estado: 'camino' });
    }

    let textoCarta = null;
    let firmaCarta = 'Kirco';
    if (d.recibe_carta_id) {
      const { data: autor, error: errAutor } = await supabase
        .from('cartas')
        .select('id, seudonimo, texto')
        .eq('id', d.recibe_carta_id)
        .maybeSingle();
      if (errAutor) throw errAutor;
      if (autor && autor.texto) { textoCarta = autor.texto; firmaCarta = autor.seudonimo || 'Kirco'; }
    } else if (d.recibe_reserva_id) {
      const { data: reserva, error: errReserva } = await supabase
        .from('cartas_reserva')
        .select('id, texto')
        .eq('id', d.recibe_reserva_id)
        .maybeSingle();
      if (errReserva) throw errReserva;
      if (reserva && reserva.texto) textoCarta = reserva.texto;
    }
    if (!textoCarta) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ estado: 'camino' });
    }

    if (!d.abierta_at) {
      await supabase.from('cartas').update({ abierta_at: new Date().toISOString() }).eq('id', d.id).is('abierta_at', null);
    }

    const { data: notaExistente, error: errNota } = await supabase
      .from('notas')
      .select('id')
      .eq('carta_id', d.id)
      .maybeSingle();
    if (errNota) throw errNota;

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      estado: 'abierta',
      seudonimo: d.seudonimo,
      saludoCarta: saludoCarta(d.saludo, d.seudonimo),
      texto: textoCarta,
      firma: firmaCarta,
      bloqueSiAprobada: d.estado === 'aprobada',
      notaYaEnviada: !!notaExistente
    });
  } catch (e) {
    console.error('carta-abierta.js', { name: e && e.name, message: e && e.message, code: e && e.code, details: e && e.details, hint: e && e.hint });
    return res.status(500).json({ estado: 'error' });
  }
};
