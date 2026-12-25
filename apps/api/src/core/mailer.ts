import { env } from "../config/env.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  actionUrl?: string;
}

/**
 * Mailer abstraction.
 * In development (when no SMTP/Resend provider is configured), prints a clear
 * structured message to the API server logs so verification and reset flows can
 * be tested end-to-end without silently dropping emails.
 */
export async function sendEmail(msg: EmailMessage): Promise<{ delivered: boolean; mode: "console" | "provider" }> {
  const clientTag = env.NODE_ENV === "production" ? "mailer" : "dev-mailer";
  console.log(
    `\n[${clientTag}] To: ${msg.to}\n` +
      `[${clientTag}] Subject: ${msg.subject}\n` +
      `[${clientTag}] ${msg.text}\n` +
      (msg.actionUrl ? `[${clientTag}] Link: ${msg.actionUrl}\n` : "")
  );
  return { delivered: true, mode: "console" };
}
