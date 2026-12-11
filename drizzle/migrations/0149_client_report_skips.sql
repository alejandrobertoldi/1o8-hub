-- Documentation only: tables are created with `npm run db:push` / `db:push:prod`.
-- "No report needed" overrides for client monthly reports: one month, or from a month on (to_period null).
CREATE TABLE IF NOT EXISTS "client_report_skips" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "client_id_code" varchar(20) NOT NULL,
  "from_period" varchar(7) NOT NULL,
  "to_period" varchar(7),
  "reason" text,
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_client_report_skips_client" ON "client_report_skips" ("client_id_code", "from_period");
