/* POST /api/navidad/panel-asignar-reserva — solo con sesión de Sara.
   body: { id (carta aprobada), reservaId (cartas_reserva) }
   Asigna a mano una carta de reserva. No envía el correo: enviada_25_at se queda
   en null (pendiente). El envío lo hace panel-repartir a partir del 25/12 00:00
   (hora de Madrid). Ver _fechas.js. */
const { requiereSesion } = require('./_auth');
const { getSupabase } = require('./_supabase');
const { ahoraEsDia25, objetivoEfectivo } = require('./_fechas');

function conflictoUnico(error) {
  return !!(error && String(error.code) === '23505');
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

  const id = String(body.id || '').trim();
  const reservaId = String(body.reservaId || '').trim();
  if (!id || !reservaId) return res.status(422).json({ error: 'Faltan datos.' });

  try {
    const supabase = getSupabase();

    const { data: reserva, error: errReserva } = await supabase
      .from('cartas_reserva')
      .select('id, texto, usada')
      .eq('id', reservaId)
      .maybeSingle();
    if (errReserva) throw errReserva;
    if (!reserva) return res.status(404).json({ error: 'No encuentro esa carta de reserva.' });
    if (reserva.usada) return res.status(409).json({ error: 'Esa carta de reserva ya se ha usado con otra persona.' });

    const { data: carta, error: errUpdate } = await supabase
      .from('cartas')
      .update({ recibe_reserva_id: reservaId })
      .eq('id', id)
      .eq('estado', 'aprobada')
      .is('recibe_carta_id', null)
      .is('recibe_reserva_id', null)
      .select('id, token, seudonimo, correo, estado, enviada_25_at')
      .maybeSingle();
    if (errUpdate) {
      if (conflictoUnico(errUpdate)) {
        return res.status(409).json({ error: 'Esa carta de reserva ya está asignada a otra persona.' });
      }
      throw errUpdate;
    }
    if (!carta) return res.status(409).json({ error: 'Esa carta ya no está disponible para asignarle una reserva (puede que ya tenga una pareja, o que ya no esté aprobada).' });

    const { data: reservaMarcada, error: errMarcar } = await supabase
      .from('cartas_reserva')
      .update({ usada: true, usada_en_carta_id: carta.id })
      .eq('id', reservaId)
      .eq('usada', false)
      .select('id')
      .maybeSingle();
    if (errMarcar || !reservaMarcada) {
      await supabase.from('cartas').update({ recibe_reserva_id: null }).eq('id', carta.id);
      if (errMarcar && !conflictoUnico(errMarcar)) throw errMarcar;
      return res.status(409).json({ error: 'Esa carta de reserva se acaba de usar con otra persona justo ahora. Elige otra.' });
    }

    /* Asignar no envía el correo, ni antes ni después del 25. */
    return res.status(200).json({
      ok: true,
      id: carta.id,
      pendienteEnvio: true,
      yaEsDia25: ahoraEsDia25(),
      objetivo: new Date(objetivoEfectivo()).toISOString()
    });
  } catch (e) {
    if (conflictoUnico(e)) {
      return res.status(409).json({ error: 'Esa carta de reserva ya está asignada a otra persona.' });
    }
    console.error('panel-asignar-reserva.js', { name: e && e.name, message: e && e.message, code: e && e.code, details: e && e.details, hint: e && e.hint });
    return res.status(500).json({ error: 'No he podido asignar la carta de reserva. Inténtalo de nuevo.' });
  }
};
