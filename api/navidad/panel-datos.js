/* GET /api/navidad/panel-datos — solo con sesión de Sara.
   Devuelve KPIs, la cola de revisión, la tabla de últimas cartas y (de momento vacías) las notas. */
const { requiereSesion } = require('./_auth');
const { getSupabase } = require('./_supabase');
const filtro = require('./_filtro');

function fechaCorta(iso) {
  try {
    return new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return iso; }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  const usuario = await requiereSesion(req, res);
  if (!usuario) return;

  try {
    const supabase = getSupabase();
    // recibe_reserva_id es una columna nueva (fase de reparto): si este proyecto de Supabase
    // todavía no la tiene, no debe tumbar el panel entero — se repite la consulta sin ella y se
    // rellena a null en cada carta (como si ninguna tuviera carta de reserva asignada todavía).
    let cartas;
    {
      const r = await supabase
        .from('cartas')
        .select('id, seudonimo, correo, idea, texto, destino_carta_id, estado, recibe_carta_id, recibe_reserva_id, enviada_25_at, creada_at, consiente_redes')
        .order('creada_at', { ascending: true });
      if (r.error && String(r.error.message || '').includes('recibe_reserva_id')) {
        console.error('panel-datos.js: recibe_reserva_id no disponible (¿falta aplicar schema.sql?)', r.error.message);
        const r2 = await supabase
          .from('cartas')
          .select('id, seudonimo, correo, idea, texto, destino_carta_id, estado, recibe_carta_id, creada_at, consiente_redes')
          .order('creada_at', { ascending: true });
        if (r2.error) throw r2.error;
        cartas = (r2.data || []).map((c) => Object.assign({ recibe_reserva_id: null, enviada_25_at: null }, c));
      } else {
        if (r.error) throw r.error;
        cartas = r.data;
      }
    }

    const porId = new Map((cartas || []).map((c) => [c.id, c]));
    const nombrePara = (c) => {
      if (!c.destino_carta_id) return 'Al azar';
      const d = porId.get(c.destino_carta_id);
      return d ? d.seudonimo : 'Al azar';
    };

    const pendientes = (cartas || []).filter((c) => c.estado === 'pendiente');
    const aprobadas = (cartas || []).filter((c) => c.estado === 'aprobada');
    const rechazadas = (cartas || []).filter((c) => c.estado === 'rechazada');
    const conDestino = (cartas || []).filter((c) => !!c.destino_carta_id);
    const alAzar = (cartas || []).filter((c) => !c.destino_carta_id);

    const elegidaPor = new Map();
    (cartas || []).forEach((c) => { if (c.destino_carta_id) elegidaPor.set(c.destino_carta_id, c); });

    // cartas_reserva es un extra (fase de reparto): si la tabla todavía no existe en este
    // proyecto de Supabase, no debe tumbar el resto del panel — solo se omite ese KPI.
    let reservaTotal = null;
    let reservaUsadas = null;
    let reservaDisponibles = [];
    try {
      const { data: reserva, error: errReserva } = await supabase.from('cartas_reserva').select('id, tema, usada');
      if (errReserva) throw errReserva;
      reservaTotal = (reserva || []).length;
      reservaUsadas = (reserva || []).filter((r) => r.usada).length;
      reservaDisponibles = (reserva || []).filter((r) => !r.usada).map((r) => ({ id: r.id, tema: r.tema }));
    } catch (eReserva) {
      console.error('panel-datos.js: cartas_reserva no disponible (¿falta aplicar schema.sql?)', eReserva && eReserva.message);
    }

    const kpis = [
      { label: 'Escritas', valor: cartas.length, nota: 'Pendientes + aprobadas + rechazadas', clase: 'kpi' },
      { label: 'Por revisar', valor: pendientes.length, nota: 'Esperando a Sara', clase: 'kpi naranja' },
      { label: 'En el buzón', valor: aprobadas.filter((c) => !c.recibe_carta_id && !c.recibe_reserva_id).length, nota: 'Aprobadas, sin repartir', clase: 'kpi' },
      { label: 'Rechazadas', valor: rechazadas.length, nota: 'No se enviaron', clase: 'kpi naranja' },
      { label: 'Con destino', valor: conDestino.length, nota: 'Eligieron a alguien', clase: 'kpi' },
      { label: 'Al azar', valor: alAzar.length, nota: 'Desconocido al azar', clase: 'kpi' }
    ];
    if (reservaTotal !== null) {
      kpis.push({ label: 'Reserva', valor: `${reservaUsadas}/${reservaTotal}`, nota: 'Usadas, solo si faltan cartas', clase: 'kpi' });
    }

    const cola = pendientes.map((c) => {
      const r = filtro.revisa(`${c.seudonimo} ${c.texto || ''}`);
      return {
        id: c.id,
        nombre: c.seudonimo,
        para: nombrePara(c),
        fecha: fechaCorta(c.creada_at),
        texto: c.texto || '',
        tono: r.ok ? 'green' : 'yellow',
        aviso: r.ok ? 'Sin avisos del filtro' : 'El filtro marcó algo: revisar con atención',
        consiente_redes: c.consiente_redes === true
      };
    });

    const fichaAprobada = (c, reservaPendiente) => {
      const elegidaPorCarta = elegidaPor.get(c.id);
      return {
        id: c.id,
        nombre: c.seudonimo,
        para: nombrePara(c),
        fecha: fechaCorta(c.creada_at),
        texto: c.texto || '',
        destinoId: c.destino_carta_id || null,
        elegidaPorId: reservaPendiente ? null : (elegidaPorCarta ? elegidaPorCarta.id : null),
        yaElegida: reservaPendiente ? null : (elegidaPorCarta ? elegidaPorCarta.seudonimo : null),
        esDeKirco: !!(c.correo && c.correo.indexOf('by.kirco+') === 0),
        recibe_reserva_id: reservaPendiente ? c.recibe_reserva_id : null,
        enviada_25_at: c.enviada_25_at || null,
        reservaPendiente,
        consiente_redes: c.consiente_redes === true
      };
    };
    const aprobadasRevisables = aprobadas
      .filter((c) => !c.recibe_carta_id && !c.recibe_reserva_id) // una vez repartida, ya es tarde para rechazarla
      .map((c) => fichaAprobada(c, false));
    const reservasPendientes = aprobadas
      .filter((c) => c.recibe_reserva_id && !c.enviada_25_at)
      .map((c) => fichaAprobada(c, true));

    const ultimas = (cartas || [])
      .slice()
      .sort((a, b) => new Date(b.creada_at) - new Date(a.creada_at))
      .slice(0, 100)
      .map((c) => ({
        nombre: c.seudonimo,
        correo: c.correo,
        para: nombrePara(c),
        estado: c.estado,
        tono: c.estado === 'aprobada' ? 'green' : c.estado === 'rechazada' ? 'orange' : 'yellow',
        fecha: fechaCorta(c.creada_at)
      }));

    const { data: notasPendientes, error: errNotas } = await supabase
      .from('notas')
      .select('id, carta_id, texto, estado, creada_at')
      .eq('estado', 'pendiente')
      .order('creada_at', { ascending: true });
    if (errNotas) throw errNotas;

    const notas = (notasPendientes || []).map((n) => {
      const cartaDe = porId.get(n.carta_id); // quien escribió la nota de agradecimiento (quien recibió la carta original)
      let paraNombre = '—';
      if (cartaDe && cartaDe.recibe_carta_id) {
        const autor = porId.get(cartaDe.recibe_carta_id); // a quien le llega el agradecimiento: quien escribió la carta original
        paraNombre = autor ? autor.seudonimo : '—';
      } else if (cartaDe && cartaDe.recibe_reserva_id) {
        paraNombre = 'Kirco (carta de reserva)'; // sin autor real: se reenvía a by.kirco@gmail.com
      }
      return {
        id: n.id,
        de: cartaDe ? cartaDe.seudonimo : '—',
        para: paraNombre,
        fecha: fechaCorta(n.creada_at),
        texto: n.texto,
        tono: 'yellow',
        estado: 'pendiente'
      };
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ kpis, cola, aprobadas: aprobadasRevisables.concat(reservasPendientes), reservaDisponibles, notas, ultimas, vacio: cola.length === 0 });
  } catch (e) {
    console.error('panel-datos.js', { name: e && e.name, message: e && e.message, code: e && e.code, details: e && e.details, hint: e && e.hint });
    return res.status(500).json({ error: 'No he podido cargar los datos del panel.' });
  }
};
