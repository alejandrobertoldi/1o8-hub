// ═══════════════════════════════════════════════════════════════
// SOP Phase 1: the signed quote, summarized for "Verify Quote Details", and
// the internal "New Client Signed" email (SOP 1.2 template). Pure, so the
// preview and the sent email are the same.
// ═══════════════════════════════════════════════════════════════

export interface SignedQuoteLine {
  title: string;
  category: string | null;
  monthly: number;
  oneTime: number;
}

export interface SignedQuoteSummary {
  clientIdCode: string;
  clientName: string;
  website: string | null;
  contactName: string | null;
  contactEmail: string | null;
  /** Service lines on the won deal (Paid Media, Email…). */
  services: string[];
  monthly: number | null;
  oneTime: number | null;
  termMonths: number | null;
  /** YYYY-MM-DD the quote was signed / the deal was won. */
  signedOn: string | null;
  quoteNumber: string | null;
  quoteUrl: string | null;
  quoteStatus: string | null;
  lines: SignedQuoteLine[];
  /** Custom terms or notes from the quote scope and the deal. */
  notes: string[];
  dealUrl: string | null;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const money = (n: number | null | undefined) =>
  n == null ? "—" : `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

const prettyDate = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—";

const INK = "#2C2B35";
const YELLOW = "#F7BF1D";
const SLATE = "#817F8A";

const h2 = (t: string) =>
  `<h2 style="margin:22px 0 8px;font-size:15px;color:${INK};border-left:4px solid ${YELLOW};padding-left:10px;">${t}</h2>`;
const row = (k: string, v: string) =>
  `<tr><td style="padding:3px 16px 3px 0;color:${SLATE};white-space:nowrap;vertical-align:top;">${k}</td><td style="padding:3px 0;">${v}</td></tr>`;
const table = (rows: string) => `<table style="border-collapse:collapse;font-size:14px;">${rows}</table>`;
const ul = (items: string[]) => `<ul style="padding-left:20px;margin:6px 0;">${items.map((i) => `<li style="margin-bottom:4px;">${i}</li>`).join("")}</ul>`;

export interface NewClientSignedInput {
  quote: SignedQuoteSummary;
  /** Start of service; defaults to the signing date. */
  startDate?: string | null;
  senderName?: string | null;
  senderRole?: string | null;
}

export function buildNewClientSignedEmail({ quote: q, startDate, senderName, senderRole }: NewClientSignedInput): { subject: string; html: string } {
  const name = esc(q.clientName);
  const link = (href: string, text: string) => `<a href="${esc(href)}" style="color:${INK};font-weight:600;">${esc(text)}</a>`;
  const contact = [q.contactName, q.contactEmail].filter(Boolean).map((s) => esc(String(s))).join(" · ") || "—";

  const services = q.services.length ? ul(q.services.map(esc)) : `<p style="margin:0;color:${SLATE};">No service lines on the deal yet.</p>`;
  const scope = q.lines.length
    ? ul(
        q.lines.map((l) => {
          const price = [l.monthly ? `${money(l.monthly)}/mo` : "", l.oneTime ? `${money(l.oneTime)} one-time` : ""].filter(Boolean).join(" + ");
          return `${esc(l.title)}${price ? ` <span style="color:${SLATE};">(${price})</span>` : ""}`;
        }),
      )
    : `<p style="margin:0;color:${SLATE};">See the quote for the line items.</p>`;
  const notes = q.notes.length ? ul(q.notes.map(esc)) : `<p style="margin:0;color:${SLATE};">None noted.</p>`;
  const links = [q.quoteUrl ? link(q.quoteUrl, `Quote ${q.quoteNumber ?? ""}`.trim()) : null, q.dealUrl ? link(q.dealUrl, "Deal in the 1o8 Hub") : null]
    .filter(Boolean)
    .join(" · ");

  const html = `
<div style="font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:640px;margin:0 auto;color:${INK};">
  <div style="background:${INK};padding:20px 24px;border-radius:12px 12px 0 0;">
    <h1 style="margin:0;font-size:20px;color:${YELLOW};">New Client Signed</h1>
    <p style="margin:4px 0 0;font-size:13px;color:#ffffff;opacity:.85;">${name}</p>
  </div>
  <div style="background:#ffffff;border:1px solid #E6E5E1;border-top:none;padding:22px 24px;border-radius:0 0 12px 12px;font-size:14px;line-height:1.6;">
    <p>Hi team,</p>
    <p>We're excited to share that <strong>${name}</strong> has officially signed their agreement. Below are the key details for onboarding and internal setup.</p>

    ${h2("Client overview")}
    ${table(
      row("Client", `${name} (${esc(q.clientIdCode)})`) +
        row("Website", q.website ? link(/^https?:\/\//i.test(q.website) ? q.website : `https://${q.website}`, q.website) : "—") +
        row("Primary contact", contact),
    )}

    ${h2("Services purchased")}
    ${services}

    ${h2("Scope highlights (from line items)")}
    ${scope}

    ${h2("Financial details")}
    ${table(
      row("Monthly recurring (MRR)", `<strong>${money(q.monthly)}</strong>`) +
        row("One-time fees", money(q.oneTime)) +
        row("Contract length", q.termMonths ? `${q.termMonths} months` : "—"),
    )}

    ${h2("Key dates")}
    ${table(row("Close date", prettyDate(q.signedOn)) + row("Service start date", prettyDate(startDate ?? q.signedOn)))}

    ${h2("Important notes / custom scope")}
    ${notes}

    ${links ? `${h2("Links")}<p style="margin:0;">${links}</p>` : ""}

    ${h2("Next steps by team")}
    ${ul([
      "<strong>Operations:</strong> update the AAC 1o8 tab.",
      "<strong>Executive Strategist:</strong> add estimated hours.",
      "<strong>Finance:</strong> activate revenue, update the P&amp;L forecast and send the invoice.",
      "<strong>Leadership:</strong> visibility for planning, resourcing and forecasting.",
    ])}

    <p style="margin-top:20px;">Please flag any questions, risks or discrepancies as soon as possible so we can ensure a smooth onboarding.</p>
    <p style="margin-top:14px;">Thank you everyone!<br/>${senderName ? esc(senderName) : "1o8 Operations"}${senderRole ? `<br/><span style="color:${SLATE};">${esc(senderRole)}</span>` : ""}</p>
  </div>
</div>`;

  return { subject: `New Client Signed – ${q.clientName}`, html };
}
