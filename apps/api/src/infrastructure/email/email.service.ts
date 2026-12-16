import { Inject, Injectable } from '@nestjs/common';
import { APP_ENV, type AppEnv } from '../../config/env';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Email adapter. No provider is chosen yet (open decision), so supported transports are:
 * console (dev only — prints the message including links), memory (tests), disabled.
 */
@Injectable()
export class EmailService {
  /** Populated only by the memory transport. */
  readonly outbox: OutgoingEmail[] = [];

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  async send(message: OutgoingEmail): Promise<void> {
    switch (this.env.EMAIL_TRANSPORT) {
      case 'memory':
        this.outbox.push(message);
        return;
      case 'console':
        process.stdout.write(
          `${JSON.stringify({ level: 'info', context: 'email-dev-transport', to: message.to, subject: message.subject, text: message.text })}\n`,
        );
        return;
      case 'disabled':
        return;
    }
  }

  verificationEmail(to: string, token: string): OutgoingEmail {
    return {
      to,
      subject: 'Confirm your WhatIf Studio email',
      text: `Confirm your email address:\n${this.env.WEB_ORIGIN}/verify-email#token=${token}\n\nThis link expires in 24 hours. If you did not create an account, ignore this message.`,
    };
  }

  passwordResetEmail(to: string, token: string): OutgoingEmail {
    return {
      to,
      subject: 'Reset your WhatIf Studio password',
      text: `Reset your password:\n${this.env.WEB_ORIGIN}/reset-password#token=${token}\n\nThis link expires in 1 hour and works once. If you did not request this, ignore this message.`,
    };
  }
}
