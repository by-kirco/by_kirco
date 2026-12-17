/* POST /api/navidad/panel-destino — solo con sesión de Sara.
   body: { id, destinoId }
   destinoId vacío o null = «Al azar». Si no, el id de otra carta aprobada.
   Guarda destino_carta_id. No empareja ni envía correos: eso lo hace panel-repartir. */
const { requiereSesion } = require('./_auth');
const { getSupabase } = require('./_supabase');

function conflictoUnico(error) {
  return !!(error && String(error.code) === '23505');
}

function limpio(valor) {
  const id = String(valor || '').trim();
  return id || null;
}

async function leeCarta(supabase, id) {
  const r = await supabase
    .from('cartas')
    .select('id, estado, destino_carta_id, recibe_carta_id, recibe_reserva_id')
    .eq('id', id)
    .maybeSingle();
  if (r.error && String(r.error.message || '').includes('recibe_reserva_id')) {
    console.error('panel-destino.js: recibe_reserva_id no disponible (¿falta aplicar schema.sql?)', r.error.message);
    const r2 = await supabase
      .from('cartas')
      .select('id, estado, destino_carta_id, recibe_carta_id')
      .eq('id', id)
      .maybeSingle();
    if (r2.error) throw r2.error;
    return r2.data ? Object.assign({ recibe_reserva_id: null }, r2.data) : null;
  }
  if (r.error) throw r.error;
  return r.data;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  const usuario = await requiereSesion(req, res);
  if (!usuario) return;

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  const id = limpio(body.id);
  const destinoId = limpio(body.destinoId);
  if (!id) return res.status(422).json({ error: 'Falta la carta.' });
  if (destinoId === id) return res.status(409).json({ error: 'Una carta no puede ir dirigida a quien la escribe.' });

  try {
    const supabase = getSupabase();
    const carta = await leeCarta(supabase, id);
    if (!carta) return res.status(404).json({ error: 'No encuentro esa carta.' });
    if (carta.estado !== 'aprobada') return res.status(409).json({ error: 'Esa carta no está aprobada.' });
    if (carta.recibe_reserva_id) return res.status(409).json({ error: 'Esa carta ya tiene una reserva asignada.' });
    if (carta.recibe_carta_id) return res.status(409).json({ error: 'Esa carta ya está repartida.' });

    const { data: yaDada, error: errDada } = await supabase
      .from('cartas')
      .select('id')
      .eq('recibe_carta_id', id)
      .maybeSingle();
    if (errDada) throw errDada;
    if (yaDada) return res.status(409).json({ error: 'Esa carta ya está repartida.' });

    if (destinoId) {
      const destino = await leeCarta(supabase, destinoId);
      if (!destino) return res.status(404).json({ error: 'No encuentro a esa persona.' });
      if (destino.estado !== 'aprobada') return res.status(409).json({ error: 'Esa persona ya no está disponible.' });
      if (destino.recibe_carta_id || destino.recibe_reserva_id) {
        return res.status(409).json({ error: 'Esa persona ya tiene una carta asignada.' });
      }
      const { data: ocupante, error: errOcupante } = await supabase
        .from('cartas')
        .select('id')
        .eq('destino_carta_id', destinoId)
        .maybeSingle();
      if (errOcupante) throw errOcupante;
      if (ocupante && ocupante.id !== id) {
        return res.status(409).json({ error: 'Esa persona ya es el destino de otra carta.' });
      }
    }

    function guarda(conReserva) {
      let q = supabase.from('cartas').update({ destino_carta_id: destinoId }).eq('id', id).eq('estado', 'aprobada').is('recibe_carta_id', null);
      if (conReserva) q = q.is('recibe_reserva_id', null);
      return q.select('id, destino_carta_id').maybeSingle();
    }

    let { data: guardada, error } = await guarda(true);
    if (error && String(error.message || '').includes('recibe_reserva_id')) {
      console.error('panel-destino.js: recibe_reserva_id no disponible (¿falta aplicar schema.sql?)', error.message);
      ({ data: guardada, error } = await guarda(false));
    }
    if (error) {
      if (conflictoUnico(error)) return res.status(409).json({ error: 'Esa persona ya es el destino de otra carta.' });
      throw error;
    }
    if (!guardada) return res.status(409).json({ error: 'Esa carta ya no se puede cambiar (puede que ya se haya repartido).' });

    return res.status(200).json({ ok: true, id: guardada.id, destinoId: guardada.destino_carta_id || null });
  } catch (e) {
    if (conflictoUnico(e)) return res.status(409).json({ error: 'Esa persona ya es el destino de otra carta.' });
    console.error('panel-destino.js', { name: e && e.name, message: e && e.message, code: e && e.code, details: e && e.details, hint: e && e.hint });
    return res.status(500).json({ error: 'No he podido guardar el destinatario. Inténtalo de nuevo.' });
  }
};
