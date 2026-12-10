import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { newBusinessActivity, newBusinessOpportunities, newBusinessQuoteEvents, newBusinessQuotes, users } from "@/lib/db/schema";
import { escapeHtml, MONTHLY_REPORT_STAFF_FROM, sendResendEmail } from "@/lib/email";
import { canUseNewBusiness } from ".";
import { quoteHref } from "./quotient";

const appUrl = () => (process.env.NEXTAUTH_URL || "https://1o8-hub.vercel.app").replace(/\/$/, "");

export type OpenQuestion = {
  id: string;
  quoteId: string;
  quoteNumber: string;
  quoteTitle: string | null;
  quoteUrl: string | null;
  company: string | null;
  dealId: string | null;
  dealName: string | null;
  ownerName: string | null;
  by: string | null;
  text: string | null;
  at: string;
};

/**
 * Customer questions on quotes (Quotient's "customer_question" webhook) that
 * nobody has marked answered yet, newest first. Quotient sends no event for
 * the answer, so the hub can't tell on its own; an accepted or declined quote
 * closes them.
 */
export async function openQuestions(): Promise<OpenQuestion[]> {
  const rows = await db
    .select({
      id: newBusinessQuoteEvents.id,
      quoteId: newBusinessQuotes.id,
      quoteNumber: newBusinessQuotes.quoteNumber,
      quoteTitle: newBusinessQuotes.title,
      quoteUrl: newBusinessQuotes.url,
      company: newBusinessQuotes.companyName,
      forName: newBusinessQuotes.forName,
      dealId: newBusinessOpportunities.id,
      dealName: newBusinessOpportunities.prospectName,
      ownerName: users.name,
      by: newBusinessQuoteEvents.by,
      text: newBusinessQuoteEvents.text,
      at: newBusinessQuoteEvents.at,
    })
    .from(newBusinessQuoteEvents)
    .innerJoin(newBusinessQuotes, eq(newBusinessQuotes.id, newBusinessQuoteEvents.quoteId))
    .leftJoin(newBusinessOpportunities, eq(newBusinessOpportunities.id, newBusinessQuotes.opportunityId))
    .leftJoin(users, eq(users.id, newBusinessOpportunities.ownerId))
    .where(
      and(
        eq(newBusinessQuoteEvents.event, "customer_question"),
        isNull(newBusinessQuoteEvents.handledAt),
        eq(newBusinessQuotes.ignored, false),
      ),
    )
    .orderBy(desc(newBusinessQuoteEvents.at));
  return rows.map(({ forName, ...r }) => ({
    ...r,
    company: r.company ?? forName,
    quoteUrl: quoteHref(r.quoteUrl),
    at: r.at.toISOString(),
  }));
}

/** Marks a question answered (or open again with handled=false). */
export async function setQuestionHandled(eventId: string, handled: boolean, userId: string) {
  const [row] = await db
    .update(newBusinessQuoteEvents)
    .set(handled ? { handledAt: new Date(), handledBy: userId } : { handledAt: null, handledBy: null })
    .where(and(eq(newBusinessQuoteEvents.id, eventId), eq(newBusinessQuoteEvents.event, "customer_question")))
    .returning({ id: newBusinessQuoteEvents.id });
  return !!row;
}

/**
 * Emails a new customer question: to the deal's owner, or (quote not on a
 * deal yet, or no owner) to everyone who can use New Business. Never throws.
 */
export async function notifyQuestion(eventId: string) {
  try {
    const q = (await openQuestions()).find((x) => x.id === eventId);
    if (!q) return;
    let to: string[] = [];
    if (q.dealId) {
      const [o] = await db
        .select({ email: users.email })
        .from(newBusinessOpportunities)
        .innerJoin(users, eq(users.id, newBusinessOpportunities.ownerId))
        .where(eq(newBusinessOpportunities.id, q.dealId))
        .limit(1);
      if (o?.email) to = [o.email];
    }
    if (!to.length) {
      const all = await db.select({ email: users.email, role: users.role, sections: users.allowedSections }).from(users);
      to = all.filter((u) => canUseNewBusiness(u.role, u.sections)).map((u) => u.email);
    }
    if (!to.length) return;
    const who = q.company ?? q.dealName ?? "A prospect";
    const subject = `${who} asked a question on quote #${q.quoteNumber}`;
    const link = `${appUrl()}/new-business`;
    const text = [
      `${q.by ?? who} asked on quote #${q.quoteNumber}${q.quoteTitle ? ` (${q.quoteTitle})` : ""}:`,
      "",
      q.text ?? "(no text)",
      "",
      q.quoteUrl ? `Answer it in Quotient: ${q.quoteUrl}` : "Answer it in Quotient.",
      `Then mark it answered in the hub: ${link}`,
    ].join("\n");
    const html = `
    <div style="font-family: Inter, Arial, sans-serif; color: #2C2B35; max-width: 560px;">
      <div style="background: #2C2B35; color: #F7BF1D; padding: 16px 24px; border-radius: 12px 12px 0 0; font-weight: 700;">New Business · customer question</div>
      <div style="background: #F4F4F2; padding: 24px; border-radius: 0 0 12px 12px;">
        <p style="margin: 0 0 12px; font-size: 15px;"><b>${escapeHtml(q.by ?? who)}</b> asked on quote <b>#${escapeHtml(q.quoteNumber)}</b>${q.quoteTitle ? ` (${escapeHtml(q.quoteTitle)})` : ""}:</p>
        <blockquote style="margin: 0 0 16px; padding: 12px 16px; background: #fff; border-left: 4px solid #F7BF1D; border-radius: 6px; white-space: pre-wrap;">${escapeHtml(q.text ?? "(no text)")}</blockquote>
        ${q.quoteUrl ? `<a href="${escapeHtml(q.quoteUrl)}" style="display: inline-block; margin-right: 8px; background: #F7BF1D; color: #2C2B35; font-weight: 600; text-decoration: none; padding: 10px 18px; border-radius: 8px;">Answer in Quotient</a>` : ""}
        <a href="${link}" style="display: inline-block; background: #2C2B35; color: #fff; font-weight: 600; text-decoration: none; padding: 10px 18px; border-radius: 8px;">Open New Business</a>
      </div>
    </div>`;
    if (process.env.VERCEL_ENV !== "production") {
      console.info(`[quotient] (not sent outside production) "${subject}" → ${to.join(", ")}\n${text}`);
      return;
    }
    await sendResendEmail({ to, subject, html, text, from: MONTHLY_REPORT_STAFF_FROM });
  } catch (err) {
    console.error("[quotient] question email", eventId, err);
  }
}

type Asker = { id: string; name: string | null; email: string | null };
type Ask = { banner: string; subject: string; lead: string; ask: string; note: string };

/** Emails the deal's owner (reply-to the asker) and logs the ask on the deal. */
async function emailDealOwner(dealId: string, asker: Asker, build: (d: { name: string; stage: string; ownerName: string | null }) => Ask) {
  const [d] = await db
    .select({ name: newBusinessOpportunities.prospectName, stage: newBusinessOpportunities.stage, ownerEmail: users.email, ownerName: users.name })
    .from(newBusinessOpportunities)
    .leftJoin(users, eq(users.id, newBusinessOpportunities.ownerId))
    .where(eq(newBusinessOpportunities.id, dealId))
    .limit(1);
  if (!d) return { ok: false as const, error: "Deal not found" };
  if (!d.ownerEmail) return { ok: false as const, error: "The deal has no owner. Set one first." };
  const a = build(d);
  const first = (d.ownerName ?? "").split(" ")[0] || "there";
  const link = `${appUrl()}/new-business`;
  const text = `Hi ${first},\n\n${a.lead}\n${a.ask}\n\n${link}${asker.name ? `\n\nAsked by ${asker.name} from the 1o8 Hub.` : ""}`;
  const html = `
    <div style="font-family: Inter, Arial, sans-serif; color: #2C2B35; max-width: 560px;">
      <div style="background: #2C2B35; color: #F7BF1D; padding: 16px 24px; border-radius: 12px 12px 0 0; font-weight: 700;">New Business · ${escapeHtml(a.banner)}</div>
      <div style="background: #F4F4F2; padding: 24px; border-radius: 0 0 12px 12px;">
        <p style="margin: 0 0 12px; font-size: 15px;">Hi ${escapeHtml(first)}, ${escapeHtml(a.lead)}</p>
        <p style="margin: 0 0 16px; font-size: 14px;">${escapeHtml(a.ask)}</p>
        <a href="${link}" style="display: inline-block; background: #F7BF1D; color: #2C2B35; font-weight: 600; text-decoration: none; padding: 10px 18px; border-radius: 8px;">Open New Business</a>
        ${asker.name ? `<p style="margin: 16px 0 0; font-size: 12px; color: #817F8A;">Asked by ${escapeHtml(asker.name)} from the 1o8 Hub.</p>` : ""}
      </div>
    </div>`;
  let sent = false;
  if (process.env.VERCEL_ENV !== "production") console.info(`[new-business] (not sent outside production) "${a.subject}" → ${d.ownerEmail}\n${text}`);
  else {
    const r = await sendResendEmail({ to: [d.ownerEmail], subject: a.subject, html, text, from: MONTHLY_REPORT_STAFF_FROM, ...(asker.email ? { replyTo: asker.email } : {}) });
    sent = r.ok;
    if (!r.ok) return { ok: false as const, error: "The email service refused it" };
  }
  await db.insert(newBusinessActivity).values({ opportunityId: dealId, by: asker.id, kind: "edit", note: a.note.replace("{owner}", d.ownerName ?? d.ownerEmail) });
  return { ok: true as const, to: d.ownerName ?? d.ownerEmail, sent };
}

/**
 * A deal in Proposal sent / Contract sent with no Quotient quote linked: asks
 * its owner (by email) to link the quote or move the deal back, and logs it
 * on the deal.
 */
export function askOwnerForQuote(dealId: string, asker: Asker) {
  return emailDealOwner(dealId, asker, (d) => {
    const stage = d.stage === "contract_sent" ? "Contract sent" : "Proposal sent";
    return {
      banner: "quote missing",
      subject: `${d.name}: which Quotient quote goes with this deal?`,
      lead: `${d.name} is in ${stage} on the New Business board, but no Quotient quote is linked to it.`,
      ask: "Please link its quote (New Business → Quotes to link → pick the deal), or, if no quote went out yet, move the deal back to the stage it's really at.",
      note: `Asked {owner} which Quotient quote goes with this deal (none linked while in ${stage}).`,
    };
  });
}

/**
 * A quote that went out long ago and is still waiting on the client: asks the
 * owner to follow up, or to mark the deal lost / on hold if it's gone cold.
 */
export function askOwnerToFollowUp(dealId: string, quoteNumber: string, days: number, asker: Asker) {
  return emailDealOwner(dealId, asker, (d) => ({
    banner: "quote waiting",
    subject: `${d.name}: quote #${quoteNumber} has waited ${days} days for an answer`,
    lead: `quote #${quoteNumber} for ${d.name} went out ${days} days ago and the client hasn't accepted or declined it.`,
    ask: "Please follow up with them. If it has gone cold, move the deal to Lost or On hold so the pipeline stays honest.",
    note: `Asked {owner} to follow up on quote #${quoteNumber} (waiting ${days} days).`,
  }));
}

/**
 * Logs a customer question by hand (one asked before the webhook sent
 * questions, or one Quotient didn't send). Shows with the others; no email.
 */
export async function addQuestion(quoteId: string, q: { by: string | null; text: string; at: Date }, userId: string) {
  const [quote] = await db.select({ id: newBusinessQuotes.id }).from(newBusinessQuotes).where(eq(newBusinessQuotes.id, quoteId)).limit(1);
  if (!quote) return null;
  const [ev] = await db
    .insert(newBusinessQuoteEvents)
    .values({ quoteId, event: "customer_question", at: q.at, by: q.by, text: q.text, payload: { manual: true, addedBy: userId } })
    .returning({ id: newBusinessQuoteEvents.id });
  return ev.id;
}
