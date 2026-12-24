/* by_kirco · Navidad — clientes Supabase.
   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY viven solo como variables de
   entorno en Vercel; nunca en el repo. */
let cliente = null;
let clienteAnon = null;
let override = null;
let llamadas = 0;

function getSupabase() {
  llamadas += 1;
  if (override) return override;
  if (cliente) return cliente;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY en las variables de entorno del proyecto en Vercel.');
  }
  // El require va aquí para que las pruebas, que nunca abren un cliente real, puedan cargar el archivo.
  const { createClient } = require('@supabase/supabase-js');
  cliente = createClient(url, key, { auth: { persistSession: false } });
  return cliente;
}

/* Cliente con la clave pública (anon/publishable): es la que entiende el login de
   Supabase Auth (email + contraseña). Nunca se usa para leer/escribir cartas directamente. */
function getSupabaseAnon() {
  if (clienteAnon) return clienteAnon;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Faltan SUPABASE_URL / SUPABASE_ANON_KEY en las variables de entorno del proyecto en Vercel.');
  }
  const { createClient } = require('@supabase/supabase-js');
  clienteAnon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return clienteAnon;
}

/* Solo para las pruebas locales. En producción (NODE_ENV=production) no hace nada útil:
   lanza, para que un despliegue no pueda sustituir el cliente real. */
function setSupabaseForTests(fake) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('setSupabaseForTests no está disponible en producción.');
  }
  override = fake;
  cliente = null;
  clienteAnon = null;
}

function resetSupabaseForTests() {
  if (process.env.NODE_ENV === 'production') return;
  override = null;
  cliente = null;
  clienteAnon = null;
  llamadas = 0;
}

function llamadasSupabase() {
  return llamadas;
}

module.exports = { getSupabase, getSupabaseAnon, setSupabaseForTests, resetSupabaseForTests, llamadasSupabase };
