/* POST /api/navidad/panel-repartir — solo con sesión de Sara (PANEL_EMAILS).
   Fase A: empareja cartas aprobadas. Quien recibió una reserva también puede ser
   remitente, para que su carta no se quede sin destinatario. No marca enviada_25_at.
   Fase B: a partir del 25/12 00:00 (hora de Madrid) envía los correos pendientes,
   incluidos los de reserva. Si el envío falla, la carta sigue pendiente.
   body.prueba === true (botón temporal): salta ahoraEsDia25() solo en la fase B,
   y solo para cartas ya emparejadas, aprobadas y con enviada_25_at null. */
const { requiereSesion } = require('./_auth');
const { getSupabase } = require('./_supabase');
const { enviaEmail } = require('./_resend');
const { plantillaEntrega } = require('./_emailTemplates');
const { ahoraEsDia25 } = require('./_fechas');

const PAUSA_MS = 250;
const MENSAJE_ANTES = 'Los correos se enviarán al pulsar Repartir a partir del 25/12 00:00';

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

function cuerpoPeticion(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  return body || {};
}

function yaEmparejadaAprobada(c) {
  return c.estado === 'aprobada' && !c.enviada_25_at && !!(c.recibe_carta_id || c.recibe_reserva_id);
}

function emparejaAlAzar(senders, targets) {
  const libres = targets.slice();
  const parejas = [];
  for (const s of senders) {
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

  const prueba = cuerpoPeticion(req).prueba === true;

  try {
    const supabase = getSupabase();
    const cartas = await leeCartas(supabase);
    const idsYaListas = new Set(cartas.filter(yaEmparejadaAprobada).map((c) => c.id));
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
    const aEnviar = prueba ? pendientes.filter((c) => idsYaListas.has(c.id)) : pendientes;

    let enviados = 0;
    let fallidos = 0;
    const errores = [];
    if (prueba || ahoraEsDia25()) {
      for (let i = 0; i < aEnviar.length; i++) {
        if (i > 0) await pausa(PAUSA_MS);
        const carta = aEnviar[i];
        const enlaceCarta = `https://www.bykirco.com/navidad/abrir.html?t=${carta.token}`;
        const plantilla = plantillaEntrega({
          seudonimo: carta.seudonimo,
          enlaceCarta,
          bloqueSiAprobada: tienenReceptor.has(carta.id)
        });
        let envio;
        try {
          envio = await enviaEmail({ to: carta.correo, subject: plantilla.subject, html: plantilla.html });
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
      enviosPendientes
    };
    if (!prueba && !ahoraEsDia25()) cuerpo.mensaje = MENSAJE_ANTES;
    return res.status(200).json(cuerpo);
  } catch (e) {
    if (conflictoUnico(e)) {
      return res.status(409).json({ error: 'Hay una asignación duplicada. Revisa las cartas antes de volver a repartir.' });
    }
    console.error('panel-repartir.js', { name: e && e.name, message: e && e.message, code: e && e.code, details: e && e.details, hint: e && e.hint });
    return res.status(500).json({ error: 'No he podido repartir las cartas. Inténtalo de nuevo.' });
  }
};
