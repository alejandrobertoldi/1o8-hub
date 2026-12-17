import { hasAdminPowers } from "@/lib/roles";
/* eslint-disable react-doctor/server-sequential-independent-await */
import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { db } from "@/lib/db";
import { clientOnboardingSteps, users } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { sendEmail } from "@/lib/email";
import { loadWelcomeEmail } from "@/lib/onboarding/welcome-email-server";
import { syncGanttOnStepComplete } from "@/lib/onboarding/sync-gantt";
import { getErrorMessage } from "@/lib/api-utils";

/** GET ?bookingUrl= — preview of the welcome email exactly as it will be sent. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ clientIdCode: string }> }) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminPowers(session.user.role) && session.user.role !== "editor") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { clientIdCode } = await params;
  const email = await loadWelcomeEmail(clientIdCode, req.nextUrl.searchParams.get("bookingUrl"));
  return NextResponse.json(email);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ clientIdCode: string }> }
) {
  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminPowers(session.user.role) && session.user.role !== "editor") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { clientIdCode } = await params;

  // Allow body to override recipient email (e.g. for manual entry)
  const body = await req.json().catch(() => ({}));

  // Manual complete toggle (for already-onboarded clients)
  if (body.manualComplete) {
    const [existing] = await db
      .select({ status: clientOnboardingSteps.status })
      .from(clientOnboardingSteps)
      .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, "send_onboarding_email")))
      .limit(1);
    if (existing?.status === "completed") {
      await db.update(clientOnboardingSteps)
        .set({ status: "pending", completedAt: null, completedBy: null, updatedAt: new Date() })
        .where(and(eq(clientOnboardingSteps.clientIdCode, clientIdCode), eq(clientOnboardingSteps.stepKey, "send_onboarding_email")));
      return NextResponse.json({ success: true, status: "pending" });
    }
    await db.insert(clientOnboardingSteps)
      .values({ clientIdCode, stepKey: "send_onboarding_email", status: "completed", completedAt: new Date(), completedBy: session.user.email ?? session.user.name ?? "unknown", metadata: { manualComplete: true } })
      .onConflictDoUpdate({
        target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
        set: { status: "completed", completedAt: new Date(), completedBy: session.user.email ?? session.user.name ?? "unknown", updatedAt: new Date() },
      });
    await syncGanttOnStepComplete(clientIdCode, "send_onboarding_email");
    return NextResponse.json({ success: true, status: "completed" });
  }

  // Accept emails[] (new) or legacy email string
  let recipientEmails: string[] = [];
  if (Array.isArray(body.emails)) {
    recipientEmails = (body.emails as unknown[]).filter((e): e is string => typeof e === "string" && e.trim().length > 0).map((e) => e.trim());
  } else if (typeof body.email === "string" && body.email.trim()) {
    recipientEmails = [body.email.trim()];
  }

  const bookingUrl = typeof body.bookingUrl === "string" ? body.bookingUrl.trim() : "";
  if (bookingUrl && !/^https:\/\//i.test(bookingUrl)) {
    return NextResponse.json({ error: "The booking link must start with https://" }, { status: 400 });
  }
  const welcome = await loadWelcomeEmail(clientIdCode, bookingUrl || null);

  // If no emails provided, fall back to AAC contact email or client-role user
  if (recipientEmails.length === 0) {
    const contactEmail = welcome.recipients[0];
    if (contactEmail) {
      recipientEmails = [contactEmail];
    } else {
      const [clientUser] = await db
        .select({ email: users.email })
        .from(users)
        .where(and(eq(users.clientIdCode, clientIdCode), eq(users.role, "client")))
        .limit(1);
      if (clientUser?.email) recipientEmails = [clientUser.email];
    }
  }

  if (recipientEmails.length === 0) {
    return NextResponse.json(
      { error: "No client email found. Provide an email address." },
      { status: 400 }
    );
  }

  const { subject, html } = welcome;
  const replyTo = welcome.replyTo ?? undefined;

  try {
    const results = await Promise.all(
      recipientEmails.map((to) => sendEmail({ to, subject, html, replyTo }))
    );
    const sent = results.every(Boolean);
    const sentTo = recipientEmails.join(", ");

    if (!sent) {
      // Mark as failed
      await db
        .insert(clientOnboardingSteps)
        .values({
          clientIdCode,
          stepKey: "send_onboarding_email",
          status: "failed",
          metadata: { error: "Email send failed — check RESEND_API_KEY" },
        })
        .onConflictDoUpdate({
          target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
          set: {
            status: "failed",
            metadata: { error: "Email send failed — check RESEND_API_KEY" },
            updatedAt: new Date(),
          },
        });

      return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
    }

    // Mark step completed
    await db
      .insert(clientOnboardingSteps)
      .values({
        clientIdCode,
        stepKey: "send_onboarding_email",
        status: "completed",
        completedAt: new Date(),
        completedBy: session.user.email ?? session.user.name ?? "unknown",
        metadata: { sentTo, bookingUrl: bookingUrl || null },
      })
      .onConflictDoUpdate({
        target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
        set: {
          status: "completed",
          completedAt: new Date(),
          completedBy: session.user.email ?? session.user.name ?? "unknown",
          metadata: { sentTo, bookingUrl: bookingUrl || null },
          updatedAt: new Date(),
        },
      });

    await syncGanttOnStepComplete(clientIdCode, "send_onboarding_email");

    return NextResponse.json({
      success: true,
      status: "completed",
      sentTo,
    });
  } catch (err) {
    const message = getErrorMessage(err);

    await db
      .insert(clientOnboardingSteps)
      .values({
        clientIdCode,
        stepKey: "send_onboarding_email",
        status: "failed",
        metadata: { error: message },
      })
      .onConflictDoUpdate({
        target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
        set: {
          status: "failed",
          metadata: { error: message },
          updatedAt: new Date(),
        },
      });

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
