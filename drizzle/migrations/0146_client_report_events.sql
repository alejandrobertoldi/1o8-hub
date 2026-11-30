-- 0146: approval history of client monthly reports. Additive only.
CREATE TABLE IF NOT EXISTS "client_report_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "report_id" uuid NOT NULL REFERENCES "client_reports"("id") ON DELETE CASCADE,
  "action" varchar(20) NOT NULL,
  "from_status" varchar(20),
  "to_status" varchar(20),
  "note" text,
  "actor_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "actor_name" varchar(255),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_client_report_events_report" ON "client_report_events" ("report_id", "created_at");
