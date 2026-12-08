import type { Env } from '../../config/env.js';
import { createLogger } from '../../shared/logger.js';
import type { EmailSender } from '../email/email.sender.js';
import type { createPortalLimits } from './client-auth.limits.js';

export function createPortalMail(
  env: Env,
  sender: EmailSender,
  limits: ReturnType<typeof createPortalLimits>,
) {
  const logger = createLogger(env.LOG_LEVEL);

  const brand = env.EMAIL_BRAND_NAME?.trim() || 'Avenor';
  const escape = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (char) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[char]!,
    );

  async function send(to: string, subject: string, url: URL, expiry: string) {
    limits.submission();
    await sender.send({
      to,
      subject,
      text: [brand, subject, url.href, expiry].join('\n\n'),
      html: `<h1>${escape(brand)}</h1><p><a href="${escape(url.href)}">${escape(subject)}</a></p><p>${escape(expiry)}</p>`,
    });
  }

  // Signup and recovery acknowledge the same way regardless of delivery or identity.
  // Detach external SMTP latency from the auth response, with bounded sender deadlines.
  function sendAccountMail(
    email: string,
    token: string,
    kind: 'verify-email' | 'reset-password',
  ) {
    const url = new URL(`/portal/${kind}`, env.APP_ORIGIN);
    url.hash = new URLSearchParams({ token }).toString();
    const verify = kind === 'verify-email';
    void send(
      email,
      verify ? 'Verify your email address' : 'Reset your password',
      url,
      verify
        ? 'This link expires in one hour.'
        : 'This link expires in 30 minutes.',
    ).catch(() =>
      logger.warn(
        { code: 'CLIENT_ACCOUNT_MAIL_FAILED' },
        'Client account email submission failed',
      ),
    );
  }

  return {
    sendAccountMail,
    async sendInvitation(
      email: string,
      token: string,
      expiresAt: Date,
      actorId: string,
    ) {
      limits.invitation(actorId);
      limits.mailRequest(email.trim().toLowerCase(), 'invitation');
      const url = new URL('/portal/invitations/accept', env.APP_ORIGIN);
      url.hash = new URLSearchParams({ token }).toString();
      await send(
        email,
        'Connect your account',
        url,
        `Expires ${expiresAt.toISOString()}.`,
      );
    },
  };
}
