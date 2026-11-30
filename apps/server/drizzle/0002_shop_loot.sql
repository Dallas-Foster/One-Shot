CREATE TABLE "loot_days" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"dry_runs" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "loot_days_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "loot_days" ADD CONSTRAINT "loot_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_loot_nonnegative" CHECK ("users"."loot" >= 0);