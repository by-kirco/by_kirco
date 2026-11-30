/* by_kirco · Navidad — dibujo de la carta en JPG (mismo estilo que el sobre aéreo).
   Pensado para /navidad/abrir.html. También se puede exigir desde las pruebas de Node
   (las funciones de texto no necesitan canvas). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KCartaJpg = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var COLOR_TINTA = '#2E2B25';
  var COLOR_PAPEL = '#F7F1E3';
  var COLOR_VERDE = '#6F9C3E';
  var COLOR_NARANJA = '#FFAA4D';
  var COLOR_RAYA = 'rgba(46,43,37,0.10)';
  var COLOR_FLOR = '#A1D66B';
  var FLOR_D = 'M445.42,365.74c-63.67-2.15-139.75,78.26-99.69,140.24,12.95,20.02,33.63,34.41,55.3,44.82-2.91,1.89-5.63,3.78-8.02,5.59-18.12,13.78-34.28,32.49-38.3,55.57-12.11,69.62,78.82,133.9,141.52,120.27,28.18-6.12,50.24-26.73,65.23-50.58,12.94,12.53,27.87,22.81,45.17,28.98,32.45,11.57,68.04,5.5,94.52-16.66,25.79-21.58,50.21-55.51,42.97-90.83-6.97-34-38.03-57.58-67.26-72.99,19.31-12.47,37.23-28.02,48.45-47.39,24.06-41.54.86-80.48-34.21-106.37-44.1-32.57-105.44-46.65-147.16-3.18-8.32,8.67-14.96,18.54-20.48,29.08C503.03,381.26,474.91,366.73,445.42,365.74ZM436.53,668.13c-18.39-20.26-25.55-43.53-7.45-66.11,9.51-11.86,22.24-20.08,35.23-27.76,12.29,21.52,32.55,39.06,55.47,48.3-.09.14-.2.27-.29.41l-.48.48c-.86,1.72-1.48,3.04-1.89,4.02-1.35,3.06-2.41,6.32-3.82,9.57-5.05,11.7-11.61,23.22-19.64,33.13-5.38,6.65-13.68,16.31-22.4,18.41C457.74,691.83,444.59,677,436.53,668.13ZM639.25,557.23c11.21,7.19,23.01,15.55,31.49,25.98,21.58,26.54,3.7,56.38-18.56,76.35-4.83,4.34-10.1,8.66-16.25,10.95-1.18.44-6.37.61-6.28.88-4.94-1.09-13.72-7.55-20.87-14.9-6.37-6.53-11.78-13.58-16.62-21.29-2.37-3.77-4.91-7.62-7.66-11.31,27.83-11.22,47.88-37.64,50.75-69.03C636.6,555.63,637.95,556.4,639.25,557.23ZM619.91,389.88c13.37.72,31.11,15.97,39.93,25.29,31.66,33.49-11.56,69.31-39.46,85.67-12.35-19.85-31-35.83-52.83-44.46,9.16-16.31,14.53-35.25,26.79-50.03C600.47,398.96,609.39,389.3,619.91,389.88ZM455.93,410.78c4.9,1.74,7.73,3.64,12.95,7.61,9.13,6.96,18,16.45,25.46,25.77,3.21,4.02,6.41,7.64,9.7,10.93-28.02,10.95-49.07,36.92-51.8,68.04-.11-.04-.1-.03,0,0,0,.01,0,.02,0,.03-10.34-3.6-19.81-7.34-28.37-12.52-25.23-15.27-31.5-37.59-15.2-63.26,9.39-14.78,24.28-33.02,42.31-36.86C452.92,410.11,454.41,410.24,455.93,410.78Z';
  var FLOR_VB = { x: 334.6, y: 345.9, w: 410.8, h: 388.1 };

  var ANCHO = 540;
  var BORDE = 10;
  var RADIO_EXT = 20;
  var RADIO_INT = 12;
  var PAD_X = 20;
  var PAD_TOP = 22;
  var PAD_BOTTOM = 76;
  var LH = 34;
  var SIZE_SALUDO = 24;
  var SIZE_CUERPO = 22;
  var FLOR_SIZE = 40;
  var FLOR_RIGHT = 14;
  var FLOR_BOTTOM = 12;

  function firmar(seudonimo) {
    var n = String(seudonimo == null ? '' : seudonimo).trim() || 'Kirco';
    return '— ' + n;
  }

  function envolverLineas(texto, medir, anchoMax) {
    var fuente = String(texto == null ? '' : texto);
    var parrafos = fuente.split(/\r\n|\n|\r/);
    var lineas = [];
    for (var p = 0; p < parrafos.length; p++) {
      var para = parrafos[p];
      if (para === '') { lineas.push(''); continue; }
      var palabras = para.split(' ');
      var actual = '';
      for (var i = 0; i < palabras.length; i++) {
        var pal = palabras[i];
        var prueba = actual ? actual + ' ' + pal : pal;
        if (medir(prueba) <= anchoMax) {
          actual = prueba;
        } else {
          if (actual) lineas.push(actual);
          if (medir(pal) > anchoMax) {
            var trozo = '';
            for (var c = 0; c < pal.length; c++) {
              var t = trozo + pal[c];
              if (medir(t) <= anchoMax) trozo = t;
              else {
                if (trozo) lineas.push(trozo);
                trozo = pal[c];
              }
            }
            actual = trozo;
          } else {
            actual = pal;
          }
        }
      }
      if (actual) lineas.push(actual);
    }
    return lineas;
  }

  function altoCarta(nLineasCuerpo) {
    var lineas = 1 + nLineasCuerpo + 1;
    var huecoFirma = LH;
    var interior = PAD_TOP + lineas * LH + huecoFirma + PAD_BOTTOM;
    return BORDE * 2 + interior;
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function patronCorreo(scale) {
    var period = 48 * scale;
    var size = Math.ceil(period * 2);
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var g = c.getContext('2d');
    g.translate(size / 2, size / 2);
    g.rotate(-Math.PI / 4);
    g.translate(-size, -size);
    var bandas = [
      [COLOR_VERDE, 14 * scale],
      [COLOR_PAPEL, 10 * scale],
      [COLOR_NARANJA, 14 * scale],
      [COLOR_PAPEL, 10 * scale]
    ];
    var x = 0;
    for (var k = 0; k < 24; k++) {
      for (var i = 0; i < bandas.length; i++) {
        g.fillStyle = bandas[i][0];
        g.fillRect(x, -size, bandas[i][1], size * 3);
        x += bandas[i][1];
      }
    }
    return g.createPattern(c, 'repeat');
  }

  function dibujarFlor(ctx, x, y, size) {
    if (typeof Path2D !== 'function') return;
    var path = new Path2D(FLOR_D);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / FLOR_VB.w, size / FLOR_VB.h);
    ctx.translate(-FLOR_VB.x, -FLOR_VB.y);
    ctx.fillStyle = COLOR_FLOR;
    ctx.fill(path);
    ctx.restore();
  }

  function esperarFuentes() {
    var carga = Promise.resolve();
    if (typeof document !== 'undefined' && document.fonts) {
      carga = document.fonts.ready;
      if (document.fonts.load) {
        carga = Promise.all([
          document.fonts.load(SIZE_SALUDO + "px 'Indie Flower'"),
          document.fonts.load(SIZE_CUERPO + "px 'Indie Flower'"),
          document.fonts.ready
        ]);
      }
    }
    return carga.catch(function () {});
  }

  function dibujar(carta, opciones) {
    opciones = opciones || {};
    var scale = opciones.scale || 2;
    var saludo = String(carta && carta.saludoCarta != null ? carta.saludoCarta : '');
    var texto = String(carta && carta.texto != null ? carta.texto : '');
    var firmaTxt = firmar(carta && carta.firma);
    var anchoTexto = ANCHO - BORDE * 2 - PAD_X * 2;

    var canvasTmp = document.createElement('canvas');
    var mctx = canvasTmp.getContext('2d');
    function medirCuerpo(s) {
      mctx.font = SIZE_CUERPO + "px 'Indie Flower', cursive";
      return mctx.measureText(s).width;
    }
    var lineas = envolverLineas(texto, medirCuerpo, anchoTexto);
    var alto = altoCarta(lineas.length);
    var maxPx = 16 * 1024 * 1024;
    if (ANCHO * alto * scale * scale > maxPx) {
      scale = Math.max(1, Math.sqrt(maxPx / (ANCHO * alto)));
    }

    var canvas = document.createElement('canvas');
    canvas.width = Math.round(ANCHO * scale);
    canvas.height = Math.round(alto * scale);
    var ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, ANCHO, alto);

    roundRect(ctx, 0, 0, ANCHO, alto, RADIO_EXT);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = patronCorreo(scale) || COLOR_VERDE;
    ctx.fillRect(0, 0, ANCHO, alto);
    ctx.restore();

    var ix = BORDE, iy = BORDE, iw = ANCHO - BORDE * 2, ih = alto - BORDE * 2;
    roundRect(ctx, ix, iy, iw, ih, RADIO_INT);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = COLOR_PAPEL;
    ctx.fillRect(ix, iy, iw, ih);

    ctx.strokeStyle = COLOR_RAYA;
    ctx.lineWidth = 1;
    var yLinea = iy;
    while (yLinea <= iy + ih) {
      ctx.beginPath();
      ctx.moveTo(ix, yLinea + 33);
      ctx.lineTo(ix + iw, yLinea + 33);
      ctx.stroke();
      yLinea += LH;
    }

    var xTexto = ix + PAD_X;
    var y = iy + PAD_TOP;
    ctx.fillStyle = COLOR_TINTA;
    ctx.textBaseline = 'alphabetic';
    ctx.font = SIZE_SALUDO + "px 'Indie Flower', cursive";
    var baseline = y + 24;
    ctx.fillText(saludo, xTexto, baseline);
    y += LH;

    ctx.font = SIZE_CUERPO + "px 'Indie Flower', cursive";
    for (var i = 0; i < lineas.length; i++) {
      baseline = y + 22;
      ctx.fillText(lineas[i], xTexto, baseline);
      y += LH;
    }
    y += LH;
    baseline = y + 22;
    var firmaW = ctx.measureText(firmaTxt).width;
    ctx.fillText(firmaTxt, ix + iw - PAD_X - firmaW, baseline);

    dibujarFlor(ctx, ix + iw - FLOR_RIGHT - FLOR_SIZE, iy + ih - FLOR_BOTTOM - FLOR_SIZE, FLOR_SIZE);
    ctx.restore();

    return canvas;
  }

  function esIOS() {
    if (typeof navigator === 'undefined') return false;
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function descargarCanvas(canvas, nombre) {
    return new Promise(function (resolve, reject) {
      if (!canvas.toBlob) {
        try {
          var url = canvas.toDataURL('image/jpeg', 0.92);
          abrirODescargar(url, nombre, true);
          resolve();
        } catch (e) { reject(e); }
        return;
      }
      canvas.toBlob(function (blob) {
        if (!blob) { reject(new Error('No se ha podido crear la imagen.')); return; }
        var url = URL.createObjectURL(blob);
        abrirODescargar(url, nombre, false);
        setTimeout(function () { URL.revokeObjectURL(url); }, 6000);
        resolve(blob);
      }, 'image/jpeg', 0.92);
    });
  }

  function abrirODescargar(url, nombre, dataUrl) {
    var a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    if (esIOS()) {
      a.target = '_blank';
    } else {
      a.download = nombre || 'carta-by_kirco.jpg';
    }
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function guardar(carta) {
    return esperarFuentes().then(function () {
      var canvas = dibujar(carta, { scale: 2 });
      return descargarCanvas(canvas, 'carta-by_kirco.jpg');
    });
  }

  return {
    firmar: firmar,
    envolverLineas: envolverLineas,
    altoCarta: altoCarta,
    dibujar: dibujar,
    guardar: guardar,
    esperarFuentes: esperarFuentes,
    ANCHO: ANCHO
  };
});
