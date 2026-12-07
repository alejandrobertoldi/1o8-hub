/**
 * Clears "accepted" from Quotient quotes that were never accepted. The quotes
 * import read Quotient's "Awaiting acceptance" (a sent quote) as accepted, so
 * those quotes showed Accepted in New Business. A quote is fixed when it has
 * an accepted date, no accepted / completed webhook event, and a status that
 * isn't Accepted or Completed.
 *
 * Dry run by default; nothing changes without --apply.
 *
 *   npm run quotes:fix-accepted                  # local DB
 *   npm run quotes:fix-accepted -- --prod        # production
 *   ... --apply                                  # write it
 */
import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  if (process.argv.includes("--prod")) {
    const url = process.env.SUPABASE_DATABASE_URL;
    if (!url) throw new Error("SUPABASE_DATABASE_URL is missing from .env.local");
    process.env.DATABASE_URL = url;
    process.env.DB_POOLER = "transaction";
  }
  const apply = process.argv.includes("--apply");

  const { db } = await import("@/lib/db");
  const { newBusinessQuoteEvents, newBusinessQuotes } = await import("@/lib/db/schema");
  const { and, eq, inArray, isNotNull } = await import("drizzle-orm");
  const { isAcceptedStatus } = await import("@/lib/new-business/quotient");

  const quotes = await db
    .select({ id: newBusinessQuotes.id, number: newBusinessQuotes.quoteNumber, title: newBusinessQuotes.title, status: newBusinessQuotes.status, linked: newBusinessQuotes.opportunityId })
    .from(newBusinessQuotes)
    .where(isNotNull(newBusinessQuotes.acceptedAt));
  const won = new Set(
    quotes.length
      ? (
          await db
            .select({ id: newBusinessQuoteEvents.quoteId })
            .from(newBusinessQuoteEvents)
            .where(and(inArray(newBusinessQuoteEvents.quoteId, quotes.map((q) => q.id)), inArray(newBusinessQuoteEvents.event, ["quote_accepted", "quote_completed"])))
        ).map((r) => r.id)
      : [],
  );
  const wrong = quotes.filter((q) => !won.has(q.id) && !isAcceptedStatus(q.status));

  console.log(`${quotes.length} quotes marked accepted; ${wrong.length} were never accepted:\n`);
  for (const q of wrong) console.log(`  #${q.number}  ${q.status ?? "(no status)"}  ${q.linked ? "linked" : "unlinked"}  ${q.title ?? ""}`);
  if (!apply) {
    console.log("\nDry run: nothing changed. Re-run with --apply to write it.");
    process.exit(0);
  }
  for (const q of wrong) {
    await db.update(newBusinessQuotes).set({ acceptedAt: null, updatedAt: new Date() }).where(eq(newBusinessQuotes.id, q.id));
  }
  console.log(`\nCleared ${wrong.length}.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
