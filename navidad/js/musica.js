/* by_kirco · Navidad — música de fondo en bucle.
   Se activa con la primera interacción (el navegador bloquea el autoplay con sonido).
   Volumen inicial 0.5, slider de 0 a 1. Si la persona silencia, se recuerda en localStorage. */
(function () {
  var SRC = '/navidad/assets/bucle_lofi_navidad.mp3';
  var MAX = 1;
  var INICIAL = 0.5;
  var KEY = 'kirco-navidad-musica-silenciada';
  var KEY_VOL = 'kirco-navidad-musica-volumen';
  var KEY_VOL_V = 'kirco-navidad-musica-volumen-v';
  var eventos = ['pointerdown', 'click', 'keydown', 'touchstart'];

  var silenciada = false;
  try { silenciada = localStorage.getItem(KEY) === '1'; } catch (e) {}

  function tope(v) {
    v = Number(v);
    if (isNaN(v)) return INICIAL;
    if (v < 0) return 0;
    if (v > MAX) return MAX;
    return v;
  }

  /* El tope antiguo era 0.1. Si ese valor quedó guardado, era el máximo de entonces,
     no una elección de quedarse bajito. En la escala nueva solo se respeta un 0.1
     marcado con la versión actual. */
  function leerVolumen() {
    var guardado = null;
    var escalaNueva = false;
    try {
      guardado = localStorage.getItem(KEY_VOL);
      escalaNueva = localStorage.getItem(KEY_VOL_V) === '1';
    } catch (e) { return INICIAL; }
    if (guardado == null || guardado === '') return INICIAL;
    var n = Number(guardado);
    if (isNaN(n)) return INICIAL;
    if (!escalaNueva && n === 0.1) return INICIAL;
    return tope(n);
  }

  function guardarVolumen(v) {
    try {
      localStorage.setItem(KEY_VOL, String(v));
      localStorage.setItem(KEY_VOL_V, '1');
    } catch (e) {}
  }

  var volumen = leerVolumen();
  var iniciado = false;
  var audio = document.createElement('audio');
  audio.src = SRC;
  audio.loop = true;
  audio.preload = 'metadata';
  audio.setAttribute('playsinline', '');
  audio.setAttribute('webkit-playsinline', '');
  audio.volume = volumen;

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

  var etiquetaVol = document.createElement('label');
  etiquetaVol.className = 'k-musica-vol';
  var oculto = document.createElement('span');
  oculto.className = 'k-visually-hidden';
  oculto.textContent = 'Volumen de la música';
  var slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '1';
  slider.step = '0.01';
  slider.value = String(volumen);
  slider.setAttribute('aria-label', 'Volumen de la música');
  etiquetaVol.appendChild(oculto);
  etiquetaVol.appendChild(slider);

  caja.appendChild(boton);
  caja.appendChild(etiquetaVol);

  function guardarSilencio(on) {
    silenciada = !!on;
    try {
      if (silenciada) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }

  function pintar() {
    var off = silenciada || audio.volume === 0;
    boton.innerHTML = off ? iconoOff : iconoOn;
    boton.setAttribute('aria-label', off ? 'Activar música' : 'Silenciar música');
    boton.setAttribute('aria-pressed', off ? 'true' : 'false');
    slider.value = String(audio.volume);
  }

  function quitarGestos() {
    eventos.forEach(function (ev) {
      document.removeEventListener(ev, enGesto, true);
    });
  }

  function ponerGestos() {
    eventos.forEach(function (ev) {
      document.addEventListener(ev, enGesto, { capture: true, passive: true });
    });
  }

  function reproducir() {
    audio.volume = tope(volumen);
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function () {
        iniciado = false;
        pintar();
        ponerGestos();
      });
    }
    pintar();
  }

  function intentarEmpezar() {
    if (iniciado || silenciada) return;
    iniciado = true;
    quitarGestos();
    reproducir();
  }

  function enGesto(e) {
    if (caja.contains(e.target)) return;
    intentarEmpezar();
  }

  boton.addEventListener('click', function () {
    var sonando = iniciado && !silenciada && !audio.paused;
    if (sonando) {
      audio.pause();
      guardarSilencio(true);
      pintar();
      return;
    }
    if (silenciada) {
      guardarSilencio(false);
      if (audio.volume === 0) {
        volumen = INICIAL;
        audio.volume = INICIAL;
      }
      if (!iniciado) {
        iniciado = true;
        quitarGestos();
      }
      reproducir();
      return;
    }
    /* Todavía no suena y el botón dice «Silenciar»: no la arranques. */
    guardarSilencio(true);
    quitarGestos();
    pintar();
  });

  slider.addEventListener('input', function () {
    volumen = tope(slider.value);
    audio.volume = volumen;
    guardarVolumen(volumen);
    if (volumen === 0) {
      audio.pause();
      guardarSilencio(true);
    } else if (silenciada) {
      guardarSilencio(false);
      if (!iniciado) {
        iniciado = true;
        quitarGestos();
      }
      reproducir();
    } else {
      pintar();
    }
  });

  function montar() {
    if (document.querySelector('.k-musica')) return;
    document.body.appendChild(caja);
    pintar();
    if (!silenciada) ponerGestos();
  }

  if (document.body) montar();
  else document.addEventListener('DOMContentLoaded', montar);
})();
