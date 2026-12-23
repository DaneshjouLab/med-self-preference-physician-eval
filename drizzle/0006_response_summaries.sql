CREATE TABLE "response_summaries" (
	"version" text PRIMARY KEY NOT NULL,
	"item_id" text NOT NULL,
	"example" boolean NOT NULL,
	"response_ids" jsonb NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_hash" text NOT NULL,
	"settings_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claimed_at" timestamp with time zone,
	"key_differences" jsonb,
	"individual_summaries" jsonb,
	"generated_at" timestamp with time zone,
	"approved_at" timestamp with time zone,
	CONSTRAINT "summary_state" CHECK ("response_summaries"."status" in ('pending','generating','draft','approved','failed')),
	CONSTRAINT "summary_content" CHECK ("response_summaries"."status" not in ('draft','approved') or
    ("response_summaries"."key_differences" is not null and "response_summaries"."individual_summaries" is not null and "response_summaries"."generated_at" is not null)),
	CONSTRAINT "summary_approval" CHECK (("response_summaries"."status" = 'approved') = ("response_summaries"."approved_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "response_summaries" ADD CONSTRAINT "response_summaries_item_id_items_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("item_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "summary_lookup" ON "response_summaries" USING btree ("item_id","example","status","approved_at");