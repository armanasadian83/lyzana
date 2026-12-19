export type FarazSmsConfig = {
  apiKey: string;
  templateId: string;
  originator: string;
  otpVariable: string;
};

const patternUrl = 'https://api.iranpayamak.com/ws/v1/sms/pattern';

export async function sendFarazSms(
  config: FarazSmsConfig,
  phone: string,
  otp: string,
  idempotencyKey: string,
  send: typeof fetch = fetch,
) {
  try {
    const response = await send(patternUrl, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Api-Key': config.apiKey,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        code: config.templateId,
        attributes: { [config.otpVariable]: otp },
        recipient: `0${phone.slice(3)}`,
        line_number: config.originator,
        number_format: 'english',
      }),
    });
    if (response.ok) {
      const body: unknown = await response.json();
      if (body && typeof body === 'object' && 'status' in body && body.status === 'success') return;
    }
  } catch {
    // Transport and response details can contain the OTP, phone or credentials.
  }
  throw new Error('SMS delivery failed');
}
