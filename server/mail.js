import nodemailer from 'nodemailer';

export const emailAddress = /^[\w.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function createDelivery(env) {
  if (!env.SMTP_HOST) {
    return {mode: 'capture', recipient: 'test@lay.invalid', async send() { return null; }};
  }
  const recipient = env.TEST_RECIPIENT?.trim();
  const sender = (env.SMTP_FROM ?? env.SMTP_USER)?.trim();
  if (!emailAddress.test(recipient ?? '') || !emailAddress.test(sender ?? '')) {
    throw new Error('SMTP requires a valid TEST_RECIPIENT and SMTP_FROM or SMTP_USER.');
  }
  const port = Number(env.SMTP_PORT ?? 587);
  const secure = env.SMTP_SECURE === 'true' || port === 465;
  const authenticated = Boolean(env.SMTP_USER);
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST, port, secure, requireTLS: authenticated && !secure,
    auth: authenticated ? {user: env.SMTP_USER, pass: env.SMTP_PASS} : undefined,
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  return {
    mode: 'smtp', recipient,
    verify: () => transport.verify(),
    async send({subject, body}) {
      const result = await transport.sendMail({from: sender, to: recipient, subject: `[Lay test] ${subject}`, text: body});
      return result.messageId;
    },
  };
}
