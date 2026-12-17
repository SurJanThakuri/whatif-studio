import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { APP_ENV, type AppEnv } from '../../config/env';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Email adapter. Provider-neutral: any SMTP service works through env settings (D-10).
 * Transports: smtp (real delivery), console (dev only, prints links), memory (tests), disabled.
 * Message bodies carry one-time links, so they are never logged by the smtp transport.
 */
@Injectable()
export class EmailService implements OnModuleDestroy {
  private smtp?: Transporter;
  /** Populated only by the memory transport. */
  readonly outbox: OutgoingEmail[] = [];

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  onModuleDestroy() {
    this.smtp?.close();
  }

  private transporter(): Transporter {
    this.smtp ??= createTransport({
      host: this.env.SMTP_HOST,
      port: this.env.SMTP_PORT,
      secure: this.env.SMTP_SECURITY === 'tls',
      requireTLS: this.env.SMTP_SECURITY === 'starttls',
      ignoreTLS: this.env.SMTP_SECURITY === 'none',
      auth:
        this.env.SMTP_USER && this.env.SMTP_PASSWORD
          ? { user: this.env.SMTP_USER, pass: this.env.SMTP_PASSWORD }
          : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    return this.smtp;
  }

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
      case 'smtp':
        await this.transporter().sendMail({
          from: this.env.EMAIL_FROM,
          to: message.to,
          subject: message.subject,
          text: message.text,
        });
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

  /** Sent instead of an error when someone signs up with an address that already has an account. */
  existingAccountEmail(to: string): OutgoingEmail {
    return {
      to,
      subject: 'Someone tried to create a WhatIf Studio account with your email',
      text: `Someone tried to sign up with this email address, but it already has a WhatIf Studio account.\n\nIf it was you, sign in here:\n${this.env.WEB_ORIGIN}/login\nForgot your password? Reset it here:\n${this.env.WEB_ORIGIN}/forgot-password\n\nIf it was not you, you can ignore this message. Your account has not been changed.`,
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
