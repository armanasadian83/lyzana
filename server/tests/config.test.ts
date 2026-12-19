import assert from 'node:assert/strict';
import test from 'node:test';
import { readConfig } from '../src/config.js';
import { sendFarazSms } from '../src/sms.js';

const defaults = {
  DATABASE_URL: 'postgresql://test:test@localhost:5433/test',
  OTP_HMAC_SECRET: 'a'.repeat(64),
  OTP_MODE: 'test',
};

test('test OTP mode requires explicit opt-in and is disabled in production', () => {
  const config = readConfig(defaults);
  assert.equal(config.otp.mode, 'test');
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.port, 4000);
  assert.ok(config.corsOrigins.has('http://localhost:8082'));
  assert.throws(() => readConfig({ ...defaults, OTP_MODE: undefined }), /OTP_MODE/);
  assert.throws(() => readConfig({ ...defaults, NODE_ENV: 'production' }), /disabled in production/);
  assert.throws(() => readConfig({ ...defaults, OTP_HMAC_SECRET: 'short' }), /OTP_HMAC_SECRET/);
});

test('live mode requires SMS credentials before the server can start', () => {
  assert.throws(() => readConfig({ ...defaults, OTP_MODE: 'farazsms' }), /FarazSMS/);
  const config = readConfig({
    ...defaults,
    NODE_ENV: 'production',
    OTP_MODE: 'farazsms',
    FARAZSMS_API_KEY: 'test-key',
    FARAZSMS_TEMPLATE_ID: 'test-template',
    FARAZSMS_ORIGINATOR: '12345',
  });
  assert.equal(config.otp.mode, 'farazsms');
  assert.equal(config.host, '127.0.0.1');
});

test('FarazSMS receives the pattern and phone, and delivery errors stay generic', async () => {
  const sms = { apiKey: 'key', templateId: 'approved', originator: '12345', otpVariable: 'code' };
  const mockSend: typeof fetch = async (input, init) => {
    assert.equal(input, 'https://api.iranpayamak.com/ws/v1/sms/pattern');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.redirect, 'error');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('Api-Key'), 'key');
    assert.equal(headers.get('Idempotency-Key'), 'challenge-id');
    assert.deepEqual(JSON.parse(String(init?.body)), {
      code: 'approved',
      attributes: { code: '045321' },
      recipient: '09123456789',
      line_number: '12345',
      number_format: 'english',
    });
    return Response.json({ status: 'success' }, { status: 201 });
  };
  await sendFarazSms(sms, '+989123456789', '045321', 'challenge-id', mockSend);
  await assert.rejects(() => sendFarazSms(sms, '+989123456789', '045321', 'challenge-id', async () => {
    throw new Error('contents of a sensitive provider response');
  }), { message: 'SMS delivery failed' });
});
