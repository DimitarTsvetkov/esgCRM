import { checkVat, sellerFromEnv, splitVatNumber } from "@esg/billing";
import { stripeClient } from "@esg/billing/stripe";
import { handleStripeEvent } from "@esg/billing/webhook";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseBillingStore } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Stripe webhook. The signature is checked against STRIPE_WEBHOOK_SECRET before anything is read.
 * Errors return 500 so Stripe delivers the event again later (it retries for up to three days).
 */
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret || !signature) return new NextResponse("Bad request", { status: 400 });
  const stripe = stripeClient();
  const payload = await request.text();
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(payload, signature, secret);
  } catch {
    return new NextResponse("Invalid signature", { status: 400 });
  }
  try {
    const seller = sellerFromEnv();
    // Our own VAT number makes VIES return a consultation number, kept on the invoice.
    const requester = seller?.vatNo ? splitVatNumber(seller.vatNo, seller.country) : null;
    const result = await handleStripeEvent(event, {
      stripe,
      store: supabaseBillingStore(createAdminClient()),
      seller,
      checkVat: (vat) =>
        checkVat(vat, { requester, baseUrl: process.env.VIES_API_BASE_URL || undefined }),
    });
    return NextResponse.json({ received: true, result });
  } catch (e) {
    console.error(
      "stripe webhook failed",
      event.type,
      event.id,
      e instanceof Error ? e.message : e,
    );
    return new NextResponse("Webhook handler failed", { status: 500 });
  }
}
