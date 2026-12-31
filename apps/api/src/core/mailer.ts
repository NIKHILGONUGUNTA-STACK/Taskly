import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  actionUrl?: string;
  actionLabel?: string;
  replyTo?: string;
}

export interface SendEmailResult {
  delivered: boolean;
  mode: "console" | "provider";
  messageId?: string;
  error?: string;
}

export interface MailerStatus {
  configured: boolean;
  mode: "smtp" | "console";
  host: string | null;
  port: number | null;
  secure: boolean;
  from: string;
  hasAuth: boolean;
}

let cachedTransporter: Transporter | null = null;

function resolveSecure(): boolean {
  return Boolean(env.SMTP_SECURE) || env.SMTP_PORT === 465;
}

function resolveFrom(): string {
  if (env.SMTP_FROM.trim()) return env.SMTP_FROM.trim();
  if (env.SMTP_USER.trim()) return `Taskly <${env.SMTP_USER.trim()}>`;
  return "Taskly <no-reply@taskly.local>";
}

export function isSmtpConfigured(): boolean {
  return env.SMTP_HOST.trim().length > 0;
}

export function getMailerStatus(): MailerStatus {
  const configured = isSmtpConfigured();
  return {
    configured,
    mode: configured ? "smtp" : "console",
    host: configured ? env.SMTP_HOST.trim() : null,
    port: configured ? env.SMTP_PORT : null,
    secure: resolveSecure(),
    from: resolveFrom(),
    hasAuth: Boolean(env.SMTP_USER.trim() && env.SMTP_PASS),
  };
}

function getTransporter(): Transporter {
  if (cachedTransporter) return cachedTransporter;

  const hasAuth = Boolean(env.SMTP_USER.trim() && env.SMTP_PASS);
  cachedTransporter = nodemailer.createTransport({
    host: env.SMTP_HOST.trim(),
    port: env.SMTP_PORT,
    secure: resolveSecure(),
    pool: true,
    maxConnections: 3,
    maxMessages: 50,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: hasAuth
      ? {
          user: env.SMTP_USER.trim(),
          pass: env.SMTP_PASS,
        }
      : undefined,
    tls: env.SMTP_IGNORE_TLS_ERRORS ? { rejectUnauthorized: false } : undefined,
  });
  return cachedTransporter;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeHttpUrl(url?: string): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function renderEmailHtml(msg: EmailMessage): string {
  const safeSubject = escapeHtml(msg.subject);
  const paragraphs = msg.text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(
      (line) =>
        `<p style="margin:0 0 12px;font-size:14px;line-height:1.55;color:#27272a;">${escapeHtml(line)}</p>`
    )
    .join("");

  const hasAction = isSafeHttpUrl(msg.actionUrl);
  const safeUrl = hasAction ? escapeHtml(msg.actionUrl!) : "";
  const safeLabel = escapeHtml(msg.actionLabel || "Open in Taskly");

  const ctaBlock = hasAction
    ? `<div style="margin:20px 0 16px;">
         <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
            style="display:inline-block;background:#0b6ef6;color:#ffffff;text-decoration:none;font-size:13.5px;font-weight:600;padding:10px 20px;border-radius:9999px;">
           ${safeLabel}
         </a>
       </div>
       <p style="margin:0;font-size:11.5px;line-height:1.45;color:#71717a;word-break:break-all;">
         Or copy this link: <a href="${safeUrl}" style="color:#0b6ef6;text-decoration:none;">${safeUrl}</a>
       </p>`
    : "";

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f9f9f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="padding:18px 24px;border-bottom:1px solid #eceef1;">
        <span style="display:inline-block;font-size:14px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;">Taskly</span>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <h1 style="margin:0 0 14px;font-size:17px;font-weight:600;letter-spacing:-0.015em;color:#0f172a;">${safeSubject}</h1>
        ${paragraphs}
        ${ctaBlock}
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;border-top:1px solid #eceef1;background:#fafafa;font-size:11.5px;color:#8b8f98;">
        Sent by Taskly. If you didn’t expect this email, you can safely ignore it.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function verifyMailerConnection(): Promise<{
  ok: boolean;
  mode: "smtp" | "console";
  error?: string;
}> {
  if (!isSmtpConfigured()) {
    return {
      ok: false,
      mode: "console",
      error: "SMTP_HOST is not configured. Emails are currently logged to the API console.",
    };
  }
  try {
    await getTransporter().verify();
    return { ok: true, mode: "smtp" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "SMTP verification failed";
    return { ok: false, mode: "smtp", error: message };
  }
}

/**
 * Outbound mailer service.
 * Uses pooled Nodemailer SMTP when SMTP_HOST is configured; otherwise logs
 * structured messages to the API console for frictionless local development.
 */
export async function sendEmail(msg: EmailMessage): Promise<SendEmailResult> {
  if (!isSmtpConfigured()) {
    const clientTag = env.NODE_ENV === "production" ? "mailer-console" : "dev-mailer";
    console.log(
      `\n[${clientTag}] To: ${msg.to}\n` +
        `[${clientTag}] Subject: ${msg.subject}\n` +
        `[${clientTag}] ${msg.text}\n` +
        (msg.actionUrl ? `[${clientTag}] Link: ${msg.actionUrl}\n` : "")
    );
    return { delivered: true, mode: "console" };
  }

  const textBody = msg.actionUrl
    ? `${msg.text}\n\n${msg.actionLabel || "Open in Taskly"}: ${msg.actionUrl}`
    : msg.text;

  try {
    const info = await getTransporter().sendMail({
      from: resolveFrom(),
      to: msg.to,
      replyTo: msg.replyTo || (env.SMTP_REPLY_TO.trim() || undefined),
      subject: msg.subject,
      text: textBody,
      html: msg.html ?? renderEmailHtml(msg),
    });
    return {
      delivered: true,
      mode: "provider",
      messageId: info.messageId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "SMTP send failed";
    console.error(`[mailer] Failed to send "${msg.subject}" to ${msg.to}: ${message}`);
    return {
      delivered: false,
      mode: "provider",
      error: message,
    };
  }
}
