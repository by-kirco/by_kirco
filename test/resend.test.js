const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { enviaEmail, setEnviaEmailForTests, resetEnviaEmailForTests } = require('../api/navidad/_resend');

describe('enviaEmail scheduledAt', { concurrency: 1 }, () => {
  const prevFetch = global.fetch;
  const prevKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.EMAIL_FROM;
  const prevNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    resetEnviaEmailForTests();
    process.env.RESEND_API_KEY = 're_test';
    process.env.EMAIL_FROM = 'by_kirco <hola@example.com>';
  });

  afterEach(() => {
    global.fetch = prevFetch;
    resetEnviaEmailForTests();
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
    if (prevFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = prevFrom;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  });

  it('el mock de pruebas recibe scheduledAt cuando viene informado', async () => {
    const vistos = [];
    setEnviaEmailForTests(async (msg) => {
      vistos.push(msg);
      return { ok: true };
    });
    const res = await enviaEmail({
      to: 'ana@example.com',
      subject: 'hola',
      html: '<p>carta</p>',
      scheduledAt: '2026-12-24T23:00:00Z'
    });
    assert.equal(res.ok, true);
    assert.equal(vistos.length, 1);
    assert.equal(vistos[0].scheduledAt, '2026-12-24T23:00:00Z');
  });

  it('si scheduledAt viene informado, el POST a Resend incluye scheduled_at', async () => {
    let cuerpo;
    global.fetch = async (url, opts) => {
      assert.equal(url, 'https://api.resend.com/emails');
      cuerpo = JSON.parse(opts.body);
      return { ok: true, json: async () => ({ id: 'email_1' }) };
    };
    const res = await enviaEmail({
      to: 'ana@example.com',
      subject: 'hola',
      html: '<p>carta</p>',
      scheduledAt: '2026-12-24T23:00:00Z'
    });
    assert.equal(res.ok, true);
    assert.equal(cuerpo.scheduled_at, '2026-12-24T23:00:00Z');
    assert.deepEqual(cuerpo.to, ['ana@example.com']);
  });

  it('si scheduledAt no viene informado, el POST a Resend no incluye scheduled_at', async () => {
    let cuerpo;
    global.fetch = async (_url, opts) => {
      cuerpo = JSON.parse(opts.body);
      return { ok: true, json: async () => ({ id: 'email_2' }) };
    };
    const res = await enviaEmail({
      to: 'ana@example.com',
      subject: 'hola',
      html: '<p>carta</p>'
    });
    assert.equal(res.ok, true);
    assert.equal(Object.prototype.hasOwnProperty.call(cuerpo, 'scheduled_at'), false);
  });
});
