/* Prueba local del flujo presentate → carta → enviar.
   Intercepta POST /api/navidad/carta. No envía cartas reales.
   Necesita playwright-core (no es dependencia del sitio) y Chrome:
   node scripts/verificar-front-navidad.mjs */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tipos = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

function servir() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent((req.url || '/').split('?')[0]);
      const full = path.normalize(path.join(root, rel));
      if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      res.writeHead(200, { 'Content-Type': tipos[path.extname(full)] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function recorrer(page, posts, ancho) {
  await page.goto(posts.base + '/navidad/presentate.html', { waitUntil: 'domcontentloaded' });

  await page.click('#b-empezar');
  await page.locator('#seudonimo-error').waitFor({ state: 'visible' });
  await page.locator('#saludo-error').waitFor({ state: 'visible' });
  assert(page.url().includes('presentate.html'), `${ancho}: avanzó sin nombre`);
  assert((await page.locator('#seudonimo').getAttribute('aria-invalid')) === 'true', `${ancho}: falta aria-invalid`);

  await page.fill('#seudonimo', 'Ana');
  await page.click('#b-empezar');
  await page.locator('#saludo-error').waitFor({ state: 'visible' });
  assert((await page.locator('#seudonimo-error').isVisible()) === false, `${ancho}: el error de nombre no se fue`);
  assert(page.url().includes('presentate.html'), `${ancho}: avanzó sin saludo`);

  await page.click('#g-saludo [data-v="otro"]');
  await page.locator('#p-saludo-vista').waitFor({ state: 'visible' });
  const vista = await page.locator('#p-saludo-vista').innerText();
  assert(vista.includes('Hola, Ana:'), `${ancho}: la vista previa de Otro no es «Hola, Ana:» (${vista})`);

  await page.click('#b-empezar');
  await page.waitForURL('**/carta.html', { timeout: 8000 });
  const guardado = await page.evaluate(() => ({
    nombre: sessionStorage.getItem('kirco-seudonimo'),
    saludo: sessionStorage.getItem('kirco-saludo')
  }));
  assert(guardado.nombre === 'Ana' && guardado.saludo === 'otro', `${ancho}: sessionStorage ${JSON.stringify(guardado)}`);

  await page.fill('#texto', 'a'.repeat(3001));
  await page.locator('#p-larga').waitFor({ state: 'visible' });
  const larga = await page.locator('#p-larga').innerText();
  assert(larga.includes('3000') && larga.includes('3001'), `${ancho}: aviso de longitud (${larga})`);
  await page.click('#b-cerrar');
  await page.waitForTimeout(600);
  assert(page.url().includes('carta.html'), `${ancho}: avanzó con más de 3000 caracteres`);

  await page.fill('#texto', 'a'.repeat(100));
  await page.click('#b-cerrar');
  await page.waitForURL('**/enviar.html', { timeout: 8000 });

  await page.fill('#correo', 'ana@example.com');
  await page.check('#acepto');
  const antes = posts.lista.length;
  await page.click('#b-enviar');
  await page.waitForTimeout(800);
  assert(posts.lista.length === antes + 1, `${ancho}: no hubo exactamente un POST interceptado`);
  const body = posts.lista[posts.lista.length - 1];
  assert(body.seudonimo === 'Ana', `${ancho}: seudónimo del POST ${body.seudonimo}`);
  assert(body.saludo === 'otro', `${ancho}: saludo del POST ${body.saludo}`);
  assert(body.texto.length === 100, `${ancho}: el texto no se conservó`);
}

async function enviarVacio(page, posts, ancho) {
  const antes = posts.lista.length;
  await page.goto(posts.base + '/navidad/enviar.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#p-falta-identidad').waitFor({ state: 'visible' });
  const href = await page.locator('#p-falta-identidad a').getAttribute('href');
  assert(href === '/navidad/presentate.html', `${ancho}: el aviso no enlaza al paso 1`);
  assert((await page.locator('#b-enviar').getAttribute('aria-disabled')) === 'true', `${ancho}: el botón no queda aria-disabled`);
  const textoGuardado = await page.evaluate(() => {
    sessionStorage.setItem('kirco-texto', 'esto no se debe borrar');
    return sessionStorage.getItem('kirco-texto');
  });
  await page.fill('#correo', 'ana@example.com');
  await page.check('#acepto');
  assert((await page.locator('#b-enviar').getAttribute('aria-disabled')) === 'true', `${ancho}: se habilitó el envío sin nombre`);
  await page.click('#b-enviar', { force: true });
  await page.waitForTimeout(400);
  assert(posts.lista.length === antes, `${ancho}: se hizo un POST con sessionStorage vacío`);
  const sigue = await page.evaluate(() => sessionStorage.getItem('kirco-texto'));
  assert(sigue === textoGuardado, `${ancho}: se borró kirco-texto`);
}

async function main() {
  const server = await servir();
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const resultados = [];
  try {
    for (const ancho of [390, 1280]) {
      const posts = { lista: [], base };
      const context = await browser.newContext({
        viewport: { width: ancho, height: ancho === 390 ? 844 : 800 },
        reducedMotion: 'reduce'
      });
      await context.route('**/*', async (route) => {
        const req = route.request();
        const url = req.url();
        if (req.method() === 'POST' && url.includes('/api/navidad/carta')) {
          posts.lista.push(req.postDataJSON());
          await route.fulfill({
            status: 201,
            contentType: 'application/json',
            body: JSON.stringify({ ok: true, id: 'local', token: 'local-token' })
          });
          return;
        }
        if (url.includes('/api/')) {
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ bolsa: [] }) });
          return;
        }
        if (/supabase\.co|api\.resend\.com|bykirco\.com/i.test(url)) {
          await route.abort();
          return;
        }
        await route.continue();
      });
      const page = await context.newPage();
      await recorrer(page, posts, ancho);
      const vacio = await context.newPage();
      await enviarVacio(vacio, posts, ancho);
      await context.close();
      resultados.push(`${ancho}px: ok (${posts.lista.length} POST interceptado, sin red real)`);
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(resultados.join('\n'));
}

main().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});
