/* by_kirco · Navidad — envío de emails transaccionales con Resend.
   RESEND_API_KEY y EMAIL_FROM viven solo como variables de entorno en Vercel; nunca en el repo.
   Usa fetch nativo contra la API de Resend, sin añadir el SDK como dependencia. */

let implPruebas = null;
let cuentaEmails = 0;

async function enviaEmail({ to, subject, html, scheduledAt }) {
  cuentaEmails += 1;
  if (implPruebas) return implPruebas({ to, subject, html, scheduledAt });
  return enviaEmailReal({ to, subject, html, scheduledAt });
}

async function enviaEmailReal({ to, subject, html, scheduledAt }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || 'by_kirco <onboarding@resend.dev>';
  if (!apiKey) {
    console.error('_resend.js: falta RESEND_API_KEY en las variables de entorno.');
    return { ok: false, error: 'Falta configurar el envío de correos (RESEND_API_KEY).' };
  }

  try {
    const payload = { from, to: [to], subject, html };
    if (scheduledAt) payload.scheduled_at = scheduledAt;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const cuerpo = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('_resend.js', { status: res.status, cuerpo });
      return { ok: false, error: (cuerpo && cuerpo.message) || `Resend respondió ${res.status}` };
    }
    return { ok: true, id: cuerpo.id };
  } catch (e) {
    console.error('_resend.js fallo de red', String(e));
    return { ok: false, error: 'No se pudo conectar con Resend.' };
  }
}

function setEnviaEmailForTests(fn) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('setEnviaEmailForTests no está disponible en producción.');
  }
  implPruebas = fn;
  cuentaEmails = 0;
}

function resetEnviaEmailForTests() {
  if (process.env.NODE_ENV === 'production') return;
  implPruebas = null;
  cuentaEmails = 0;
}

function llamadasEmail() {
  return cuentaEmails;
}

module.exports = { enviaEmail, setEnviaEmailForTests, resetEnviaEmailForTests, llamadasEmail };
