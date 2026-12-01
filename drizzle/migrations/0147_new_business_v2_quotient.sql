-- New Business v2 + Quotient (2026-12-01). Applied with `npm run db:push` /
-- `npm run db:push:prod`; kept here for reference, not in the journal.

ALTER TABLE "new_business_opportunities"
  ADD COLUMN IF NOT EXISTS "business_unit" varchar(40) DEFAULT '1O8' NOT NULL,
  ADD COLUMN IF NOT EXISTS "industry" varchar(80),
  ADD COLUMN IF NOT EXISTS "contact_title" varchar(255),
  ADD COLUMN IF NOT EXISTS "other_emails" text[] DEFAULT '{}' NOT NULL,
  ADD COLUMN IF NOT EXISTS "contact_phone" varchar(60),
  ADD COLUMN IF NOT EXISTS "referred_by" varchar(255),
  ADD COLUMN IF NOT EXISTS "scope_category" varchar(40),
  ADD COLUMN IF NOT EXISTS "monthly_fee" numeric(12, 2),
  ADD COLUMN IF NOT EXISTS "one_time_fee" numeric(12, 2),
  ADD COLUMN IF NOT EXISTS "term_months" integer,
  ADD COLUMN IF NOT EXISTS "value_source" varchar(20) DEFAULT 'none' NOT NULL,
  ADD COLUMN IF NOT EXISTS "value_basis" text,
  ADD COLUMN IF NOT EXISTS "probability_override" numeric(4, 3),
  ADD COLUMN IF NOT EXISTS "last_touch_date" date,
  ADD COLUMN IF NOT EXISTS "revisit_date" date,
  ADD COLUMN IF NOT EXISTS "quote_numbers" text[] DEFAULT '{}' NOT NULL,
  ADD COLUMN IF NOT EXISTS "streak_url" text,
  ADD COLUMN IF NOT EXISTS "lost_category" varchar(20),
  ADD COLUMN IF NOT EXISTS "import_key" varchar(255);
ALTER TABLE "new_business_opportunities" ALTER COLUMN "stage" SET DEFAULT 'lead';
CREATE UNIQUE INDEX IF NOT EXISTS "uq_new_business_import_key" ON "new_business_opportunities" ("import_key");

CREATE TABLE IF NOT EXISTS "new_business_quotes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "quote_number" varchar(20) NOT NULL UNIQUE,
  "title" text,
  "url" text,
  "status" varchar(40),
  "for_name" varchar(255),
  "contact_name" varchar(255),
  "contact_email" varchar(255),
  "company_name" varchar(255),
  "currency" varchar(10),
  "total" numeric(12, 2),
  "monthly_total" numeric(12, 2),
  "one_time_total" numeric(12, 2),
  "sent_at" timestamp with time zone,
  "valid_until" date,
  "accepted_at" timestamp with time zone,
  "declined_at" timestamp with time zone,
  "views" integer DEFAULT 0 NOT NULL,
  "last_event" varchar(40),
  "last_event_at" timestamp with time zone,
  "origin" varchar(20) DEFAULT 'webhook' NOT NULL,
  "opportunity_id" uuid REFERENCES "new_business_opportunities"("id") ON DELETE SET NULL,
  "ignored" boolean DEFAULT false NOT NULL,
  "raw" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_new_business_quotes_opp" ON "new_business_quotes" ("opportunity_id");

CREATE TABLE IF NOT EXISTS "new_business_quote_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "quote_id" uuid NOT NULL REFERENCES "new_business_quotes"("id") ON DELETE CASCADE,
  "event" varchar(40) NOT NULL,
  "at" timestamp with time zone DEFAULT now() NOT NULL,
  "by" varchar(255),
  "text" text,
  "payload" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_new_business_quote_events_quote" ON "new_business_quote_events" ("quote_id", "at");
