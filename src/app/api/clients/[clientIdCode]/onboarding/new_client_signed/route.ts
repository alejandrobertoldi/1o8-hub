import { NextRequest, NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-db";
import { db } from "@/lib/db";
import { clientOnboardingSteps } from "@/lib/db/schema";
import { hasAdminPowers } from "@/lib/roles";
import { sendEmail } from "@/lib/email";
import { buildNewClientSignedEmail } from "@/lib/onboarding/new-client-signed";
import { defaultNotificationRecipients, loadSignedQuote } from "@/lib/onboarding/new-client-signed-server";
import { getErrorMessage } from "@/lib/api-utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function authorize() {
  const session = await getAuthSession();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!hasAdminPowers(session.user.role) && session.user.role !== "editor") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { session };
}

async function build(clientIdCode: string, senderName: string | null) {
  const quote = await loadSignedQuote(clientIdCode);
  const email = buildNewClientSignedEmail({ quote, senderName, senderRole: senderName ? "1o8 Operations" : null });
  return { quote, ...email };
}

/** GET — the signed quote summary, the email preview and the default recipients. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ clientIdCode: string }> }) {
  const auth = await authorize();
  if (auth.error) return auth.error;
  const { clientIdCode } = await params;
  const [built, recipients] = await Promise.all([build(clientIdCode, auth.session.user.name ?? null), defaultNotificationRecipients(clientIdCode)]);
  return NextResponse.json({ ...built, recipients });
}

/** POST { emails: string[] } — send the internal notification and complete the step. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ clientIdCode: string }> }) {
  const auth = await authorize();
  if (auth.error) return auth.error;
  const { session } = auth;
  const { clientIdCode } = await params;
  const body = await req.json().catch(() => ({}));
  const emails = [...new Set((Array.isArray(body.emails) ? body.emails : []).map((e: unknown) => String(e ?? "").trim().toLowerCase()).filter(Boolean))] as string[];
  const bad = emails.filter((e) => !EMAIL_RE.test(e));
  if (bad.length) return NextResponse.json({ error: `Not an email: ${bad.join(", ")}` }, { status: 400 });
  if (emails.length === 0) return NextResponse.json({ error: "Add at least one recipient" }, { status: 400 });

  const { subject, html } = await build(clientIdCode, session.user.name ?? null);
  try {
    const results = await Promise.all(emails.map((to) => sendEmail({ to, subject, html, replyTo: session.user.email ?? undefined })));
    if (!results.every(Boolean)) return NextResponse.json({ error: "Some emails failed to send (check RESEND_API_KEY)" }, { status: 500 });
  } catch (err) {
    return NextResponse.json({ error: getErrorMessage(err) }, { status: 500 });
  }

  const by = session.user.email ?? session.user.name ?? "unknown";
  const now = new Date();
  const metadata = { sentTo: emails.join(", "), sentAt: now.toISOString() };
  await db
    .insert(clientOnboardingSteps)
    .values({ clientIdCode, stepKey: "new_client_signed", status: "completed", completedAt: now, completedBy: by, metadata })
    .onConflictDoUpdate({
      target: [clientOnboardingSteps.clientIdCode, clientOnboardingSteps.stepKey],
      set: { status: "completed", completedAt: now, completedBy: by, metadata, updatedAt: now },
    });
  return NextResponse.json({ success: true, status: "completed", sentTo: metadata.sentTo });
}
