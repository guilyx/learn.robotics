ALTER TABLE "code_saves" ADD COLUMN "deleted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "code_saves" ADD COLUMN "synced_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "code_saves_synced_idx" ON "code_saves" USING btree ("user_id","synced_at");