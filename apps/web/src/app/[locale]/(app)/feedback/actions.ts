"use server";

import { isLocale, type Locale } from "@esg/i18n";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { getActiveMembership, getMemberships, getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export interface FeedbackState {
  error?: string;
}

const schema = z.object({
  locale: z.string().refine(isLocale),
  kind: z.enum(["problem", "idea", "question", "praise"]),
  message: z.string().trim().min(3).max(4000),
  page: z.string().trim().max(300).optional(),
  rating: z.enum(["", "1", "2", "3", "4", "5"]).optional(),
});

/** Saves a pilot company's feedback; our team reads it in the staff console. */
export async function sendFeedback(_: FeedbackState, formData: FormData): Promise<FeedbackState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "message" ? "feedback.tooShort" : "required" };
  }
  const { locale, kind, message, page, rating } = parsed.data;
  const user = await getUser();
  if (!user) return redirect({ href: "/login", locale: locale as Locale });
  const active = await getActiveMembership(await getMemberships(user.id));
  // A support visit is not a membership: our own staff do not send feedback for a customer.
  if (!active || active.support) return { error: "generic" };
  const supabase = await createClient();
  const { error } = await supabase.from("feedback").insert({
    organization_id: active.organizationId,
    user_id: user.id,
    kind,
    message,
    page: page || null,
    rating: rating ? Number(rating) : null,
  });
  if (error) return { error: "generic" };
  return redirect({
    href: { pathname: "/feedback", query: { done: "sent" } },
    locale: locale as Locale,
  });
}
