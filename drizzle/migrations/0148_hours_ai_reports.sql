-- Documentation only: tables are created with `npm run db:push` / `db:push:prod`.
-- Hours AI reports: Claude's read of where a date range's hours go, saved per range + scope.
CREATE TABLE IF NOT EXISTS "hours_ai_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "range_from" date NOT NULL,
  "range_to" date NOT NULL,
  "scope" varchar(80) NOT NULL,
  "report" jsonb NOT NULL,
  "instruction" text,
  "model" varchar(60),
  "cost_usd" numeric(8, 4),
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_hours_ai_reports_range" ON "hours_ai_reports" ("scope", "range_from", "range_to", "created_at");
