/* by_kirco · Navidad — piano de fondo, en bucle y sin corte.
   Apagado hasta que la persona lo enciende. El navegador no deja sonar solo.
   Si lo dejó encendido, la página siguiente espera su primer toque y retoma. */
(function () {
  if (/\/panel\.html$/.test(location.pathname)) return;

  var OGG = '/navidad/assets/audio/piano_navidad_loop.ogg';
  var MP3 = '/navidad/assets/audio/piano_navidad_loop.mp3';
  var VOLUMEN = 0.08;
  var FUNDIDO = 1.5;
  var KEY = 'kirco-navidad-musica';

  var quiere = false;
  try { quiere = localStorage.getItem(KEY) === '1'; } catch (e) {}

  var ctx = null;
  var gain = null;
  var fuente = null;
  var buffer = null;
  var pedido = null;
  var reserva = null;
  var sonando = false;
  var pidiendo = false;
  var token = 0;
  var gestosPuestos = false;

  function guardar(on) {
    quiere = !!on;
    try {
      if (quiere) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }

  function oggSoportado() {
    var a = document.createElement('audio');
    if (!a.canPlayType) return false;
    return !!(a.canPlayType('audio/ogg; codecs="vorbis"') || a.canPlayType('audio/ogg; codecs="opus"') || a.canPlayType('audio/ogg'));
  }

  function urlInicial() {
    return oggSoportado() ? OGG : MP3;
  }

  function traer(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('audio');
      return r.arrayBuffer();
    });
  }

  function reservar() {
    if (reserva || buffer) return;
    var url = urlInicial();
    traer(url).then(function (bytes) {
      if (!reserva) reserva = { url: url, bytes: bytes };
    }).catch(function () {});
  }

  function cuandoOcioso(fn) {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 2500 });
    else setTimeout(fn, 700);
  }

  function decodificar(bytes) {
    return new Promise(function (ok, mal) {
      var asentado = false;
      function bien(buf) { if (!asentado) { asentado = true; ok(buf); } }
      function fallo() { if (!asentado) { asentado = true; mal(new Error('decode')); } }
      var resultado;
      try {
        resultado = ctx.decodeAudioData(bytes.slice(0), bien, fallo);
      } catch (e) {
        fallo();
        return;
      }
      if (resultado && typeof resultado.then === 'function') resultado.then(bien, fallo);
    });
  }

  function bytesDe(url) {
    if (reserva && reserva.url === url) return Promise.resolve(reserva.bytes);
    return traer(url);
  }

  function obtenerBuffer() {
    if (buffer) return Promise.resolve(buffer);
    if (pedido) return pedido;
    var url = urlInicial();
    pedido = bytesDe(url).then(function (bytes) {
      return decodificar(bytes).catch(function () {
        if (url === MP3) throw new Error('decode');
        return bytesDe(MP3).then(decodificar);
      });
    }).then(function (buf) {
      buffer = buf;
      return buf;
    }).catch(function (e) {
      pedido = null;
      throw e;
    });
    return pedido;
  }

  function contextoEnGesto() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      var re = ctx.resume();
      if (re && re.catch) re.catch(function () {});
    }
    return ctx;
  }

  function cortarFuente() {
    if (!fuente) return;
    try { fuente.stop(); } catch (e) {}
    try { fuente.disconnect(); } catch (e) {}
    fuente = null;
  }

  function sonar(buf) {
    if (!quiere || !ctx || !buf || !buf.duration) return;
    cortarFuente();
    var nodo = ctx.createBufferSource();
    nodo.buffer = buf;
    nodo.loop = true;
    nodo.loopStart = 0;
    nodo.loopEnd = buf.duration;
    nodo.connect(gain);
    fuente = nodo;
    var ahora = ctx.currentTime;
    gain.gain.cancelScheduledValues(ahora);
    gain.gain.setValueAtTime(0, ahora);
    nodo.start(0);
    gain.gain.linearRampToValueAtTime(VOLUMEN, ahora + FUNDIDO);
    sonando = true;
    if (document.hidden) {
      var p = ctx.suspend();
      if (p && p.catch) p.catch(function () {});
    }
  }

  function arrancar() {
    if (sonando || pidiendo) return;
    if (!contextoEnGesto()) return;
    pidiendo = true;
    var mio = ++token;
    obtenerBuffer().then(function (buf) {
      if (mio !== token || !quiere) { pidiendo = false; return; }
      pidiendo = false;
      sonar(buf);
    }).catch(function () { pidiendo = false; });
  }

  function apagar() {
    var mio = ++token;
    sonando = false;
    pidiendo = false;
    if (!ctx || !gain || !fuente) return;
    var nodo = fuente;
    var ahora = ctx.currentTime;
    gain.gain.cancelScheduledValues(ahora);
    gain.gain.setValueAtTime(gain.gain.value, ahora);
    gain.gain.linearRampToValueAtTime(0, ahora + FUNDIDO);
    setTimeout(function () {
      if (mio !== token) return;
      try { nodo.stop(); } catch (e) {}
      try { nodo.disconnect(); } catch (e) {}
      if (fuente === nodo) fuente = null;
    }, Math.round(FUNDIDO * 1000) + 60);
  }

  var caja = document.createElement('div');
  caja.className = 'k-musica';
  var boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'k-musica-btn';

  var iconoOn =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path fill="currentColor" d="M4 9.5v5h3.2L12 18.8V5.2L7.2 9.5H4zm11.2 1.1a3.2 3.2 0 0 1 0 2.8l1.3.8a4.8 4.8 0 0 0 0-4.4l-1.3.8zm1.9-3.2a7.2 7.2 0 0 1 0 9.2l1.3.8a8.8 8.8 0 0 0 0-10.8l-1.3.8z"/>' +
    '</svg>';
  var iconoOff =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path fill="currentColor" d="M4 9.5v5h3.2L12 18.8V5.2L7.2 9.5H4z"/>' +
      '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M15.2 9.2l5.6 5.6M20.8 9.2l-5.6 5.6"/>' +
    '</svg>';

  function pintar() {
    boton.innerHTML = quiere ? iconoOn : iconoOff;
    boton.setAttribute('aria-label', quiere ? 'Silenciar música' : 'Activar música');
    boton.setAttribute('aria-pressed', quiere ? 'true' : 'false');
  }

  boton.addEventListener('click', function () {
    if (quiere) {
      guardar(false);
      apagar();
      pintar();
      return;
    }
    guardar(true);
    pintar();
    arrancar();
  });

  function enGesto(e) {
    if (quiere && ctx && ctx.state === 'suspended') {
      var re = ctx.resume();
      if (re && re.catch) re.catch(function () {});
    }
    if (!quiere || sonando || pidiendo) return;
    if (e && caja.contains(e.target)) return;
    arrancar();
  }

  function ponerGestos() {
    if (gestosPuestos) return;
    gestosPuestos = true;
    document.addEventListener('pointerdown', enGesto, { capture: true, passive: true });
    document.addEventListener('click', enGesto, { capture: true, passive: true });
  }

  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) {
      if (sonando && ctx.state === 'running') {
        var p = ctx.suspend();
        if (p && p.catch) p.catch(function () {});
      }
      return;
    }
    if (quiere && sonando && ctx.state === 'suspended') {
      var re = ctx.resume();
      if (re && re.catch) re.catch(function () {});
    }
  });

  function montar() {
    if (document.querySelector('.k-musica')) return;
    caja.appendChild(boton);
    document.body.appendChild(caja);
    pintar();
    ponerGestos();
    cuandoOcioso(reservar);
  }

  if (document.body) montar();
  else document.addEventListener('DOMContentLoaded', montar);
})();
