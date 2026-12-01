# New Business v2: plan

Status: decisions taken 2026-12-01; first build (import + Quotient) done, see "As built" at the end.

## Why

Today new business lives in three places:

- **Aalap's sheet** ("New Business Prospect Tracker"): 59 prospects across Heart Creative, 1O8 and Market Foundry, plus an outreach cadence of about 35 warm contacts and a dashboard.
- **Streak** (Gmail CRM): the real pipeline once a prospect is qualified. The sheet exists partly because Streak has no Business Unit field.
- **Quotient**: quotes (#534, #543, #552, #554, #555…). The values often never reach the sheet ("value not on file", "check Quotient").

The hub has a beta pipeline (`/new-business`) that nobody uses yet. Jake's direction: Aalap moves to the hub, the hub does not copy the sheet. So v2 takes what the sheet does well, drops what is a workaround, and adds the practices that dedicated sales tools build in.

## What the sheet tells us (keep)

| Sheet practice | Keep as |
|---|---|
| Business Unit on every row (Heart Creative / 1O8 / Market Foundry) | Required deal field; every report splits by it |
| Next Step + Next Step Date; past dates turn red | Required on every open deal; overdue list |
| Weighted monthly = fee × probability | Weighted pipeline, probability from stage |
| Monthly fee, one-time projects divided by 6 | Separate monthly and one-time values; one "comparable monthly" figure with the rule stated (see decisions) |
| "Estimate basis" column (why this number) | Value source: Quote / Verbal / Default estimate |
| Follow-up health: overdue (20), no next step (15), not in Streak (14) | Hygiene panel on the dashboard |
| Outreach cadence: warm (day 1, 2, 6, 14) and cold (1, 3, 7, 14, 21); a reply stops it and moves the row to Prospects | Cadences that create the next touch as a task |
| Lost notes, "revisit May 2027", "on hold until January" | Lost reason (picklist) and a revisit date that brings the deal back |
| Referral partners (Breef, Forward Edge, Whole Brain…) | Partners as records, so referral sources can be counted |

Drop: the "In Streak?" and "Streak Box Link" columns (the hub becomes the pipeline), duplicated stage lists, and free-text values that hide the real number.

## What the hub has today

- One table, `new_business_opportunities`: prospect, one contact, owner, source, services, deal type (retainer or project), value, stage, next step, notes, lost reason. Plus `new_business_stage_history`.
- Board with stages contact → first meeting → building pitch → pitch presented → quote sent → won / lost / on hold. Weighted totals.
- Every pitch gets a project number (1O87xxxx) so the team logs pitch hours to it. This is unique to the hub: cost of sale per deal.
- Missing: business unit, companies with several contacts, several deals per company, next-step enforcement, quotes, cadences, dashboard, import.
- The tables were created with `db:push`. There is no migration file for them, so v2 adds one.

## Practices from sales tools worth taking

1. **Every open deal has a next activity** (Pipedrive's core rule). A deal with no next step is flagged, not just a blank cell.
2. **Rotting deals**: a deal idle in a stage longer than that stage's limit turns amber, then red.
3. **Stage exit criteria**: each stage says what must be true to move on, for example "Proposal sent" needs a quote or a value. Probability belongs to the stage, so totals stay honest. An override is allowed but shown.
4. **Companies, contacts and deals are separate**. Redcon1 already has three rows; one company holds many deals and contacts.
5. **Required lost reason** from a short list (price, timing, chose another agency, no budget, not a fit, went quiet, we declined). This enables win/loss analysis.
6. **Source attribution**: lead source plus referral partner on every deal, so we can see which channels and partners bring revenue.
7. **Sequences**: a cadence generates the next touch on schedule, and any reply stops it.
8. **One timeline per deal**: stage changes, notes, quote events, emails and meetings, in order.
9. **Forecast and velocity**: weighted pipeline by month of expected close, conversion per stage, average days per stage, win rate by unit and source.
10. **Won deal hand-off**: a won deal starts the client set-up (client record, team, onboarding). Tools like HubSpot need integrations for this; the hub already has the client side.

## Quotient

What Quotient offers (from its help pages):

- **No public REST API.** We cannot pull quotes on demand.
- **Export**: Account Settings → Import / Export Data → "Summary of Quotes" (quote number, title, for name, contact, email, total, currency, status, last status change, sent, expiry). One file per year, by the year the quote was sent; no line items (a separate "Quotes with Price Items" export has them). Drafts are not included.
- **Webhooks** (admin only, Account Settings → Webhooks) for six events: quote sent, customer viewed, quote accepted, quote completed, quote declined, customer asked a question.
- The payload carries the quote number, title, link, status, totals, valid-until date, client contact (name, email, company) and line items, including subscription items.
- Failed deliveries are retried at 5, 10 and 15 minutes; after three failures every webhook pauses and the admin is emailed. Logs are kept 7 days.
- "Expired" has no event; we work it out from valid-until.
- Signing is not documented, so the hub URL carries a long secret token.

Plan:

- Add an endpoint `POST /api/webhooks/quotient/<secret>` that stores every event and links the quote to a deal.
  - Match on the quote number if the deal already has it.
  - Otherwise match on the contact email, then the company domain.
  - Unmatched quotes go to a "Quotes to link" list.
- On the deal, a Quotes panel shows each quote with its status, total (monthly and one-time from the line items), views and acceptance.
- Events move the deal:
  - Quote sent: suggests "Proposal sent" and sets the value from the quote.
  - Quote accepted: suggests Won.
  - Quote declined: suggests Lost.
  - Viewed or a question: adds a timeline entry and notifies the owner.
  - The owner confirms the stage change; we suggest rather than move it for them.
- Past quotes cannot be pulled. The quote number and value go on the deal at import, and webhooks cover everything from then on.
- Needs: a Quotient admin to add the webhook URL, and confirmation that our plan includes webhooks (the pricing page does not say).

## Proposed v2

### Stages (one list for all units)

| Stage | Probability | Exit criteria | Rots after |
|---|---|---|---|
| Lead | 10% | Contact and unit known | 14 days |
| Capability meet | 25% | Meeting held | 21 days |
| Audit / discovery | 40% | Audit or brief delivered | 21 days |
| Proposal sent | 50% | Quote or proposal sent, value set | 14 days |
| Contract sent | 75% | Contract or SOW out | 14 days |
| Won | 100% | Signed or quote accepted | — |
| Lost | 0% | Lost reason set | — |
| On hold | 0% | Revisit date set | Returns on its revisit date |

How the sheet's stages map:

- Lead → Lead; Capability Meet → Capability meet.
- Audit Requested and Audit in Process → Audit / discovery.
- Pitched-Contract Sent → Proposal sent, or Contract sent when a contract went out.
- Closed - Won → Won; Closed - Lost and Declined → Lost (reason "we declined" for Declined).
- Lapsed → On hold.

### Data

- **Companies**: name, domain, industry, size, notes; whether it is a current client (linked to the AAC client code).
- **Contacts**: name, title, email, phone, LinkedIn; linked to a company.
- **Deals**:
  - Who and what: company, primary contact plus others, business unit, owner, services or project type, scope category.
  - Source: lead source and referral partner.
  - Money:
    - monthly fee, one-time fee and term in months;
    - value source: quote, verbal or default;
    - probability, from the stage with an override.
  - Dates: expected start date, next step and its date, revisit date.
  - Close: lost reason and note.
  - Links: quote numbers; the pitch project number (kept).
- **Activities**: note, call, meeting, email, task or touch, each with a date, who and whether it is done. The next step is simply the earliest open task.
- **Partners**: referral partners with their contact and the deals they sent.
- **Cadences and enrollments**: track (warm or cold), steps (day offset and channel), current step, status (active, replied, stopped, bounced, do not send).
- **Quotes**: one row per Quotient quote plus its event log.

### Screens

- **Pipeline board**: filter by unit and owner; drag between stages; rotting colors; exit criteria checked when a card moves.
- **List view**: like the sheet, with sorting and filters and inline edit of the next step. Gives Aalap a familiar view.
- **Deal page**: details, contacts, timeline, quotes, hours logged to the pitch, and a "Mark won → set up client" button.
- **Today**: my overdue and due-today steps, cadence touches due, quote events since yesterday. Also a card on My Dashboard.
- **Outreach**: the cadence list, which replaces the "Outreach Cadence" tab.
- **Dashboard**: the sheet's dashboard (by stage × unit, open and weighted monthly, follow-up health) plus forecast by expected start month, win rate, days per stage and source/partner performance.

### Access

Keep the existing `new-business` section permission. Owners see everything; Jake and Aalap get the section. Decide whether partners outside 1o8 (Heart Creative, Market Foundry) need any view.

## Phases

1. **Foundation and import** (largest). New tables plus migration, the new stage list, companies, contacts and deals, list and board views, deal page with timeline. One-time import of the sheet's Prospects, Outreach Cadence and Lists, with a dry run to check first. Aalap stops editing the sheet after this.
2. **Follow-up discipline**: required next step, rotting, Today view, My Dashboard card, a weekly email digest to owners (overdue and stale deals).
3. **Quotient**: webhook endpoint, quote matching, Quotes panel, stage suggestions, "Quotes to link".
4. **Outreach cadences**: tasks generated on schedule; reply or bounce stops the cadence; converting a touch to a deal. The hub does not send email in this phase.
5. **Insights and hand-off**: forecast, win/loss, velocity, source/partner reports; Won → client set-up.
6. **Later, optional**: Gmail and Calendar sync for last touch and meetings, which is what Streak does today. After that Streak can be retired.

## Decisions needed

1. **Streak**: does the hub replace it from phase 1 (Aalap stops creating boxes), or run alongside until Gmail sync (phase 6)? Recommended: the hub is the pipeline from phase 1. Streak stays only as Aalap's Gmail tracker until phase 6.
2. **Business units**: track Heart Creative and Market Foundry deals in the 1o8 Hub too? The sheet does, and the totals mix them.
3. **Comparable monthly value**: keep the sheet's rule of one-time fee ÷ 6? Or show monthly and one-time separately and add first-year value (monthly × 12 + one-time)? Recommended: show both and add first-year value.
4. **Quotient**: who is the admin who can add the webhook, and is webhooks included in our plan?
5. **Default values**: the sheet fills unknown fees with defaults ($3,750 Market Foundry, $8,000 1O8 / Heart). Keep defaults, marked as "default estimate", or leave blank so the gap is visible?
6. **Who sees it**: Jake, Aalap, owners; anyone at Heart Creative or Market Foundry?

## Decisions (2026-12-01)

1. **Streak**: the hub is the pipeline from now on; the Streak box link is kept on each deal while Aalap still tracks Gmail there (until phase 6).
2. **Business units**: only **1O8** deals are imported and tracked. Heart Creative and Market Foundry stay in the sheet. The field stays, so other units can be added later.
3. **Value**: monthly and one-time are kept separately, plus **first-year value** (monthly × term, 12 months at most, + one-time). The ÷ 6 rule is dropped; the import reads the one-time fee back out of the sheet's "$X one-time / 6" notes.
4. **Quotient**: the user has access (admin needed for webhooks).
5. **Defaults**: kept, marked "estimate" (value source = Default estimate), so totals match the sheet and the gap is visible.
6. **Access**: owners, Jake and Aalap (the existing `new-business` section). Nobody outside 1o8.

## As built (2026-12-01)

Scope is narrower than phase 1: deals keep one table (no separate companies/contacts/activities yet), and cadences wait for phase 4.

- **Deal fields** (`new_business_opportunities`): business unit, industry, contact title/phone/other emails, lead source (the sheet's list) and referred by, project types, scope category, monthly fee, one-time fee, term, value source + basis, probability override, last touch, revisit date, quote numbers, Streak link, lost category. Beta rows keep working: old stage and source ids map onto the new ones (`normalizeStage`, `normalizeSource`) and the old `value` is read as a monthly or one-time fee until edited.
- **Stages**: Lead 10% → Capability meet 25% → Audit / discovery 40% → Proposal sent 50% → Contract sent 75% → Won / Lost / On hold, each with its exit criteria.
- **Sheet import** (`src/lib/new-business/sheet-import.ts`, Import → "Aalap's tracker"): the Prospects tab downloaded as CSV; 1O8 rows only; dry run first; re-running updates the same deals (`import_key = sheet:<company>`). Sheet stage mapping as above; "Pitched-Contract Sent" becomes Contract sent when a contract/MSA is mentioned, and On hold when the next step starts with "On hold". A probability that differs from the sheet's own stage default is kept as an override. Quote numbers (#552…) are read from the notes.
- **Quotient** (`quotient.ts`, `quotes-server.ts`):
  - Webhook `POST /api/webhooks/quotient/<QUOTIENT_WEBHOOK_SECRET>` stores each quote (`new_business_quotes`) and event (`new_business_quote_events`), splits line items into monthly (subscription items) and one-time, and links the quote by quote number → contact email → email domain (not free mail) → company name. Ties stay unlinked.
  - A linked "quote sent / accepted" sets the deal's value from the quote unless it already came from a quote.
  - The deal dialog lists its quotes and suggests the stage (accepted → Won, declined → Lost, sent → Proposal sent); the owner confirms.
  - "Quotes to link" on the page: link by hand, or "Not a 1O8 deal" (ignored).
  - Import → "Quotient quotes" takes the Summary of Quotes export for past quotes (no line items, so it only adds quote numbers to deals).
- **Board**: tiles (open monthly + weighted, first-year value + weighted, follow-up health: overdue / no next step / no value / estimates, hours), board and sortable list views, owner filter.
- Not yet: emailing the owner on quote events, timeline of quote events on the deal, cadences, companies/contacts split, forecast reports.
