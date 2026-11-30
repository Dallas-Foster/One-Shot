// Outgoing email: Resend's HTTP API in production, the console in development.
import type { Env } from '../env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export function resendMailer(apiKey: string, from: string, fetchFn: typeof fetch): Mailer {
  return {
    async send(message) {
      const res = await fetchFn(RESEND_ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`Resend responded ${res.status}: ${detail.slice(0, 200)}`);
      }
    },
  };
}

/** Prints the email instead of sending it, so magic links work locally without an account. */
export function consoleMailer(log: (line: string) => void): Mailer {
  return {
    send(message) {
      log(`[mail] to ${message.to}: ${message.subject}\n${message.text}`);
      return Promise.resolve();
    },
  };
}

export function mailerFromEnv(
  env: Env,
  fetchFn: typeof fetch,
  log: (line: string) => void,
): Mailer {
  if (env.RESEND_API_KEY !== undefined && env.MAIL_FROM !== undefined) {
    return resendMailer(env.RESEND_API_KEY, env.MAIL_FROM, fetchFn);
  }
  return consoleMailer(log);
}
