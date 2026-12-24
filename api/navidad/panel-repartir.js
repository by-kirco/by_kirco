/* POST /api/navidad/panel-repartir — solo con sesión de Sara (PANEL_EMAILS).
   Fase A: empareja cartas aprobadas. Primero los destino_carta_id manuales,
   luego el resto al azar, sin autoasignaciones ni dos cartas para la misma persona.
   Quien recibió una reserva también puede ser remitente, para que su carta no se
   quede sin destinatario. No marca enviada_25_at.
   Fase B: envía o programa en Resend los correos pendientes, incluidos los de
   reserva. Antes del 25/12 00:00 (hora de Madrid) se programan con scheduled_at;
   a partir de esa hora salen al momento. Si Resend no responde ok, la carta
   sigue pendiente. */
const { requiereSesion } = require('./_auth');
const { getSupabase } = require('./_supabase');
const { enviaEmail } = require('./_resend');
const { plantillaEntrega } = require('./_emailTemplates');
const { ahoraEsDia25, objetivoEfectivo } = require('./_fechas');

let PAUSA_MS = 600; // ~1,7 req/s: el plan gratuito de Resend suele limitar a 2 req/s.
const MENSAJE_PROGRAMADO = 'Los correos quedaron programados en Resend para el 25/12 a las 00:00.';

function isoUtc(ms) {
  const iso = new Date(ms).toISOString();
  return iso.endsWith('.000Z') ? iso.slice(0, -5) + 'Z' : iso;
}

function conflictoUnico(error) {
  return !!(error && String(error.code) === '23505');
}

function pausa(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function porId(a, b) {
  return String(a.id).localeCompare(String(b.id));
}

function ficha(c) {
  return { id: c.id, seudonimo: c.seudonimo };
}

function baraja(lista) {
  const arr = lista.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function emparejaAlAzar(senders, targets) {
  const libres = baraja(targets);
  const parejas = [];
  for (const s of baraja(senders)) {
    const idx = libres.findIndex((t) => t.id !== s.id);
    if (idx === -1) {
      const selfIdx = libres.findIndex((t) => t.id === s.id);
      const otro = selfIdx !== -1
        ? parejas.find((p) => p.target.id !== s.id && p.sender.id !== s.id)
        : null;
      if (otro) {
        const destinoDeOtro = otro.target;
        otro.target = libres[selfIdx];
        parejas.push({ sender: s, target: destinoDeOtro });
        libres.splice(selfIdx, 1);
        continue;
      }
      continue;
    }
    parejas.push({ sender: s, target: libres[idx] });
    libres.splice(idx, 1);
  }
  return parejas;
}

function planearParejas(senders, receptors) {
  const receptorPorId = new Map(receptors.map((r) => [r.id, r]));
  const libres = new Set(receptors.map((r) => r.id));
  const parejas = [];
  const emparejados = new Set();
  const orden = senders.slice().sort(porId);

  for (const s of orden) {
    const dest = s.destino_carta_id;
    if (!dest || dest === s.id || !libres.has(dest)) continue;
    libres.delete(dest);
    parejas.push({ sender: s, target: receptorPorId.get(dest) });
    emparejados.add(s.id);
  }

  const azarSenders = orden.filter((s) => !emparejados.has(s.id));
  const azarTargets = receptors.filter((r) => libres.has(r.id)).sort(porId);
  parejas.push(...emparejaAlAzar(azarSenders, azarTargets));

  const vistos = new Set();
  const seguras = [];
  for (const p of parejas) {
    if (!p.sender || !p.target) continue;
    if (p.sender.id === p.target.id) continue;
    if (vistos.has(p.target.id)) continue;
    vistos.add(p.target.id);
    seguras.push(p);
  }
  return seguras;
}

async function leeCartas(supabase) {
  const cols = 'id, token, seudonimo, correo, estado, destino_carta_id, recibe_carta_id, recibe_reserva_id, enviada_25_at';
  const r = await supabase.from('cartas').select(cols);
  if (r.error && String(r.error.message || '').includes('recibe_reserva_id')) {
    console.error('panel-repartir.js: recibe_reserva_id no disponible (¿falta aplicar schema.sql?)', r.error.message);
    const r2 = await supabase.from('cartas').select('id, token, seudonimo, correo, estado, destino_carta_id, recibe_carta_id, enviada_25_at');
    if (r2.error) throw r2.error;
    return (r2.data || []).map((c) => Object.assign({ recibe_reserva_id: null }, c));
  }
  if (r.error) throw r.error;
  return r.data || [];
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  const usuario = await requiereSesion(req, res);
  if (!usuario) return;

  try {
    const supabase = getSupabase();
    const cartas = await leeCartas(supabase);
    const aprobadas = cartas.filter((c) => c.estado === 'aprobada');
    const yaEntregadas = new Set(cartas.map((c) => c.recibe_carta_id).filter(Boolean));
    const senders = aprobadas.filter((c) => !yaEntregadas.has(c.id));
    const receptors = aprobadas.filter((c) => !c.recibe_carta_id && !c.recibe_reserva_id);
    const participantes = new Set(senders.map((c) => c.id).concat(receptors.map((c) => c.id)));

    const hechas = [];
    if (participantes.size >= 2) {
      const plan = planearParejas(senders, receptors);
      for (const pareja of plan) {
        const { data: actualizada, error: errUpdate } = await supabase
          .from('cartas')
          .update({ recibe_carta_id: pareja.sender.id })
          .eq('id', pareja.target.id)
          .is('recibe_carta_id', null)
          .is('recibe_reserva_id', null)
          .select('id')
          .maybeSingle();
        if (errUpdate) {
          if (conflictoUnico(errUpdate)) continue;
          throw errUpdate;
        }
        if (actualizada) hechas.push(pareja);
      }
    }

    const senderOk = new Set(hechas.map((p) => p.sender.id));
    const targetOk = new Set(hechas.map((p) => p.target.id));
    const cartasSinDestinatario = senders.filter((s) => !senderOk.has(s.id)).map(ficha);
    const sinCarta = receptors.filter((r) => !targetOk.has(r.id)).map(ficha);

    const trasEmparejar = await leeCartas(supabase);
    const tienenReceptor = new Set(trasEmparejar.map((c) => c.recibe_carta_id).filter(Boolean));
    const pendientes = trasEmparejar.filter((c) => !c.enviada_25_at && (c.recibe_carta_id || c.recibe_reserva_id));

    let enviados = 0;
    let fallidos = 0;
    const errores = [];
    const programar = !ahoraEsDia25();
    const scheduledAt = programar ? isoUtc(objetivoEfectivo()) : undefined;
    for (let i = 0; i < pendientes.length; i++) {
      if (i > 0) await pausa(PAUSA_MS);
      const carta = pendientes[i];
      const enlaceCarta = `https://www.bykirco.com/navidad/abrir.html?t=${carta.token}`;
      const plantilla = plantillaEntrega({
        seudonimo: carta.seudonimo,
        enlaceCarta,
        bloqueSiAprobada: tienenReceptor.has(carta.id)
      });
      let envio;
      try {
        const payload = { to: carta.correo, subject: plantilla.subject, html: plantilla.html };
        if (scheduledAt) payload.scheduledAt = scheduledAt;
        envio = await enviaEmail(payload);
      } catch (e) {
        envio = { ok: false, error: e && e.message };
      }
      if (!envio || !envio.ok) {
        fallidos += 1;
        const detalle = (envio && envio.error) || 'No se pudo enviar el correo.';
        errores.push(String(detalle));
        console.error('panel-repartir.js: email no enviado', detalle);
        continue;
      }
      try {
        const marcado = await supabase
          .from('cartas')
          .update({ enviada_25_at: new Date().toISOString() })
          .eq('id', carta.id)
          .is('enviada_25_at', null)
          .select('id')
          .maybeSingle();
        if (marcado.error) throw marcado.error;
        if (marcado.data) enviados += 1;
      } catch (e) {
        fallidos += 1;
        errores.push(String((e && e.message) || 'No se pudo marcar el envío.'));
        console.error('panel-repartir.js: no se pudo marcar enviada_25_at', e && e.message);
      }
    }

    const alFinal = await leeCartas(supabase);
    const enviosPendientes = alFinal.filter((c) => !c.enviada_25_at && (c.recibe_carta_id || c.recibe_reserva_id)).length;
    const cuerpo = {
      ok: true,
      emparejadas: hechas.length,
      cartasSinDestinatario,
      sinCarta,
      enviados,
      fallidos,
      errores,
      enviosPendientes,
      programado: programar
    };
    if (programar) cuerpo.mensaje = MENSAJE_PROGRAMADO;
    return res.status(200).json(cuerpo);
  } catch (e) {
    if (conflictoUnico(e)) {
      return res.status(409).json({ error: 'Hay una asignación duplicada. Revisa las cartas antes de volver a repartir.' });
    }
    console.error('panel-repartir.js', { name: e && e.name, message: e && e.message, code: e && e.code, details: e && e.details, hint: e && e.hint });
    return res.status(500).json({ error: 'No he podido repartir las cartas. Inténtalo de nuevo.' });
  }
};

function setPausaMsForTests(ms) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('setPausaMsForTests no está disponible en producción.');
  }
  PAUSA_MS = ms;
}

function resetPausaMsForTests() {
  if (process.env.NODE_ENV === 'production') return;
  PAUSA_MS = 600;
}

module.exports.setPausaMsForTests = setPausaMsForTests;
module.exports.resetPausaMsForTests = resetPausaMsForTests;
