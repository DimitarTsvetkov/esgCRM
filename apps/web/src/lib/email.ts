import "server-only";
import type { Email } from "./notifications-core";

export type SendResult = "sent" | "skipped" | "failed";

/** Whether an email service is set up. Without it, emails are skipped and links shown instead. */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

/**
 * Sends one email through Resend (EU sub-processor, docs/plan/08). RESEND_API_BASE_URL points
 * to a local stand-in in tests. Never throws: callers record the result.
 */
export async function sendEmail(to: string, email: Email): Promise<SendResult> {
  if (!emailConfigured()) return "skipped";
  const base = (process.env.RESEND_API_BASE_URL ?? "https://api.resend.com").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [to],
        subject: email.subject,
        html: email.html,
        text: email.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
