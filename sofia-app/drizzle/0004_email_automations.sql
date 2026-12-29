CREATE TYPE "public"."outreach_channel" AS ENUM('EMAIL', 'SMS', 'WHATSAPP', 'INSTAGRAM', 'WEBSITE');--> statement-breakpoint
ALTER TYPE "public"."automation_type" ADD VALUE 'APPOINTMENT_CONFIRMATION';--> statement-breakpoint
ALTER TABLE "campaigns" ALTER COLUMN "channel" SET DATA TYPE "public"."outreach_channel" USING "channel"::text::"public"."outreach_channel";--> statement-breakpoint
ALTER TABLE "followups" ALTER COLUMN "channel" SET DATA TYPE "public"."outreach_channel" USING "channel"::text::"public"."outreach_channel";--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "subject" text;--> statement-breakpoint
ALTER TABLE "followups" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "followups" ADD COLUMN "unsubscribe_hash" text;--> statement-breakpoint
CREATE INDEX "followups_campaign_idx" ON "followups" USING btree ("campaign_id") WHERE "followups"."campaign_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "followups_dedupe_unique" ON "followups" USING btree ("organization_id","dedupe_key");--> statement-breakpoint
CREATE UNIQUE INDEX "followups_unsubscribe_unique" ON "followups" USING btree ("unsubscribe_hash");