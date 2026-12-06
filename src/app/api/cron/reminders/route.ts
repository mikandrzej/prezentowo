import { sendReservationReminders } from "@/server/claims";

// Wywoływać np. raz dziennie: curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://.../api/cron/reminders
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const sent = await sendReservationReminders();
  return Response.json({ sent });
}

// Vercel Cron wysyła GET z tym samym nagłówkiem
export const GET = POST;
