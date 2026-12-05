/* POST /api/navidad/carta
   Guarda una carta nueva. Toda la validación que importa vive aquí, nunca solo en el navegador:
   plazo, límite de 100, un correo = una carta activa, destino único, filtro de contenido. */
const crypto = require('crypto');
const { getSupabase } = require('./_supabase');
const filtro = require('./_filtro');

const TOTAL = 100;
const PLAZO_UTC = '2026-12-23T22:59:59Z'; // 23/12/2026 23:59 Europe/Madrid
const SALUDOS_VALIDOS = { querido: 'querido', querida: 'querida', neutro: 'otro', otro: 'otro' };
const SALUDO_INVALIDO = 'Elige cómo quieres que te saluden: Querido, Querida u Otro.';

function correoValido(correo) {
  return typeof correo === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo);
}

function generaToken() {
  return crypto.randomBytes(24).toString('base64url'); // 32 caracteres, aleatorio, no secuencial
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  const seudonimo = String(body.seudonimo || '').trim();
  const correo = String(body.correo || '').trim().toLowerCase();
  const texto = String(body.texto || '').trim();
  const idea = body.idea ? String(body.idea).trim().slice(0, 400) : null;
  const saludo = SALUDOS_VALIDOS[String(body.saludo || '').trim()] || null;
  const destinoId = body.destino_carta_id ? String(body.destino_carta_id).trim() : null;
  const acepto18 = body.acepto_18 === true;

  if (!acepto18) return res.status(422).json({ error: 'Marca la casilla: tienes que tener 18 años o más y aceptar la política de privacidad.' });
  if (!seudonimo) return res.status(422).json({ error: 'Escribe tu nombre o seudónimo.' });
  if (seudonimo.length > 40) return res.status(422).json({ error: 'Tu nombre o seudónimo es demasiado largo (máximo 40 caracteres).' });
  if (!saludo) return res.status(422).json({ error: SALUDO_INVALIDO });
  if (!correoValido(correo)) return res.status(422).json({ error: 'Escribe un correo válido.' });
  if (texto.length < 80) return res.status(422).json({ error: 'Escribe un poquito más: hacen falta al menos 80 caracteres.' });
  if (texto.length > 3000) return res.status(422).json({ error: 'Tu carta es demasiado larga.' });

  const filtroTexto = filtro.revisa(texto);
  const filtroNombre = filtro.revisa(seudonimo);
  if (!filtroTexto.ok || !filtroNombre.ok) {
    return res.status(422).json({ error: 'Hay algo en tu carta o en tu seudónimo que no puede ir (insultos, amenazas, discriminación, contenido sexual, enlaces o datos de contacto). Revísalo y vuelve a intentarlo.' });
  }

  if (Date.now() > new Date(PLAZO_UTC).getTime()) {
    return res.status(403).json({ error: 'El plazo para escribir ha terminado.' });
  }

  /* Solo el deploy de preview: mismas validaciones, pero no hay Supabase ni Resend.
     Producción no entra aquí. */
  if (process.env.VERCEL_ENV === 'preview') {
    return res.status(201).json({ ok: true, demo: true, id: 'demo', token: 'demo' });
  }

  let stage = 'init';
  try {
    stage = 'getSupabase';
    const supabase = getSupabase();

    stage = 'bloqueado';
    try {
      const { data: bloqueo, error: errBloqueo } = await supabase
        .from('correos_bloqueados')
        .select('correo')
        .eq('correo', correo)
        .maybeSingle();
      if (errBloqueo) throw errBloqueo;
      if (bloqueo) {
        return res.status(403).json({ error: 'No puedo aceptar cartas desde este correo.' });
      }
    } catch (eBloqueo) {
      // correos_bloqueados es una tabla nueva: si este proyecto de Supabase todavía no la
      // tiene, no debe impedir que nadie escriba — se trata como si no hubiera nadie bloqueado.
      console.error('carta.js: correos_bloqueados no disponible (¿falta aplicar schema.sql?)', eBloqueo && eBloqueo.message);
    }

    stage = 'count';
    const { count: escritas, error: errCount } = await supabase
      .from('cartas')
      .select('id', { count: 'exact', head: true })
      .in('estado', ['pendiente', 'aprobada']);
    if (errCount) throw errCount;
    if ((escritas || 0) >= TOTAL) {
      return res.status(403).json({ error: 'El buzón está lleno: ya hay 100 cartas.' });
    }

    stage = 'previas';
    const { data: previas, error: errPrevias } = await supabase
      .from('cartas')
      .select('id')
      .eq('correo', correo)
      .in('estado', ['pendiente', 'aprobada'])
      .limit(1);
    if (errPrevias) throw errPrevias;
    if (previas && previas.length) {
      return res.status(409).json({ error: 'Ya hay una carta en el buzón con este correo.' });
    }

    if (destinoId) {
      stage = 'destino';
      const { data: destino, error: errDestino } = await supabase
        .from('cartas')
        .select('id, estado, recibe_carta_id')
        .eq('id', destinoId)
        .maybeSingle();
      if (errDestino) throw errDestino;
      if (!destino || destino.estado !== 'aprobada' || destino.recibe_carta_id) {
        return res.status(409).json({ error: 'Esa persona ya no está disponible. Elige otra opción o escribe al azar.' });
      }
    }

    stage = 'insert';
    const token = generaToken();
    const { data: insertada, error: errInsert } = await supabase
      .from('cartas')
      .insert({
        token,
        correo,
        seudonimo,
        saludo,
        idea,
        texto,
        destino_carta_id: destinoId || null,
        estado: 'pendiente',
        acepto_18_privacidad_at: new Date().toISOString(),
        consiente_redes: body.consiente_redes === true
      })
      .select('id, token')
      .single();

    if (errInsert) {
      if (errInsert.code === '23505') {
        if (String(errInsert.message || '').includes('destino')) {
          return res.status(409).json({ error: 'Esa persona ya ha sido elegida por otra carta justo ahora. Elige otra opción o escribe al azar.' });
        }
        return res.status(409).json({ error: 'Ya hay una carta en el buzón con este correo.' });
      }
      throw errInsert;
    }

    return res.status(201).json({ ok: true, id: insertada.id, token: insertada.token });
  } catch (e) {
    console.error('carta.js', stage, {
      name: e && e.name,
      message: e && e.message,
      code: e && e.code,
      details: e && e.details,
      hint: e && e.hint,
      status: e && e.status,
      stack: e && e.stack
    });
    return res.status(500).json({ error: 'No he podido guardar tu carta. Inténtalo de nuevo en un momento.' });
  }
};
