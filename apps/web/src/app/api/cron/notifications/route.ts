import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { deliverEmails, runScan } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Called by the scheduler (vercel.json crons) with "Authorization: Bearer <CRON_SECRET>".
//   ?task=scan    once a day: add reminders (expiry, trial end, due actions, stale data)
//   ?task=instant every 15 minutes: email notifications to people on "each notification"
//   ?task=daily   once a day: digest email to people on "one summary a day"

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: NextRequest) {
  if (!authorised(request)) return new NextResponse("Not found", { status: 404 });
  const task = request.nextUrl.searchParams.get("task");
  try {
    if (task === "scan") {
      const created = await runScan();
      // Reminders go out straight away to people on instant emails.
      const emails = await deliverEmails("instant");
      return NextResponse.json({ created, emails });
    }
    if (task === "instant" || task === "daily") {
      return NextResponse.json({ emails: await deliverEmails(task) });
    }
    return new NextResponse("Not found", { status: 404 });
  } catch (e) {
    console.error("cron notifications failed", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
