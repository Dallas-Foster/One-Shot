CREATE TYPE "public"."equip_slot" AS ENUM('mask');--> statement-breakpoint
CREATE TYPE "public"."inventory_source" AS ENUM('loot', 'stripe', 'crazygames', 'grant');--> statement-breakpoint
CREATE TYPE "public"."item_kind" AS ENUM('mask', 'outfit', 'vehicle', 'pack');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('started', 'finished', 'validated', 'rejected', 'voided');--> statement-breakpoint
CREATE TYPE "public"."user_kind" AS ENUM('guest', 'email', 'crazygames');--> statement-breakpoint
CREATE TYPE "public"."week_status" AS ENUM('scheduled', 'open', 'closed', 'ranked');--> statement-breakpoint
CREATE TABLE "buildings" (
	"id" text NOT NULL,
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "buildings_id_version_pk" PRIMARY KEY("id","version")
);
--> statement-breakpoint
CREATE TABLE "equipped" (
	"user_id" uuid NOT NULL,
	"slot" "equip_slot" NOT NULL,
	"item_id" text NOT NULL,
	CONSTRAINT "equipped_user_id_slot_pk" PRIMARY KEY("user_id","slot")
);
--> statement-breakpoint
CREATE TABLE "friendships" (
	"user_id" uuid NOT NULL,
	"friend_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "friendships_user_id_friend_id_pk" PRIMARY KEY("user_id","friend_id")
);
--> statement-breakpoint
CREATE TABLE "inventory" (
	"user_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"source" "inventory_source" NOT NULL,
	"acquired_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_user_id_item_id_pk" PRIMARY KEY("user_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" "item_kind" NOT NULL,
	"name" text NOT NULL,
	"price_cents" integer,
	"loot_cost" integer,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "magic_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"email" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pack_items" (
	"pack_id" text NOT NULL,
	"item_id" text NOT NULL,
	CONSTRAINT "pack_items_pack_id_item_id_pk" PRIMARY KEY("pack_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "practice_bests" (
	"user_id" uuid NOT NULL,
	"week_id" integer NOT NULL,
	"score" integer NOT NULL,
	"ticks" integer NOT NULL,
	"inputs" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "practice_bests_user_id_week_id_pk" PRIMARY KEY("user_id","week_id")
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_ref" text NOT NULL,
	"item_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchases_provider_ref_unique" UNIQUE("provider_ref")
);
--> statement-breakpoint
CREATE TABLE "ranked_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"week_id" integer NOT NULL,
	"entry" integer NOT NULL,
	"seed" bigint NOT NULL,
	"status" "run_status" DEFAULT 'started' NOT NULL,
	"inputs" text DEFAULT '' NOT NULL,
	"last_tick" integer DEFAULT 0 NOT NULL,
	"claimed_score" integer,
	"claimed_ticks" integer,
	"claimed_hash" bigint,
	"score" integer,
	"ticks" integer,
	"clean" boolean,
	"caught" boolean,
	"splits" jsonb,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"validated_at" timestamp with time zone,
	CONSTRAINT "ranked_runs_user_week_unique" UNIQUE("user_id","week_id")
);
--> statement-breakpoint
CREATE TABLE "reward_claims" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "reward_claims_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "user_kind" NOT NULL,
	"external_id" text,
	"email" text,
	"display_name" text NOT NULL,
	"friend_code" text NOT NULL,
	"loot" integer DEFAULT 0 NOT NULL,
	"is_founder" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_friend_code_unique" UNIQUE("friend_code"),
	CONSTRAINT "users_kind_external_id_unique" UNIQUE("kind","external_id")
);
--> statement-breakpoint
CREATE TABLE "weeks" (
	"id" integer PRIMARY KEY NOT NULL,
	"building_id" text NOT NULL,
	"building_version" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ranked_opens_at" timestamp with time zone NOT NULL,
	"ranked_closes_at" timestamp with time zone NOT NULL,
	"status" "week_status" DEFAULT 'scheduled' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "equipped" ADD CONSTRAINT "equipped_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipped" ADD CONSTRAINT "equipped_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_friend_id_users_id_fk" FOREIGN KEY ("friend_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pack_items" ADD CONSTRAINT "pack_items_pack_id_items_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pack_items" ADD CONSTRAINT "pack_items_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_bests" ADD CONSTRAINT "practice_bests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_bests" ADD CONSTRAINT "practice_bests_week_id_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."weeks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ranked_runs" ADD CONSTRAINT "ranked_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ranked_runs" ADD CONSTRAINT "ranked_runs_week_id_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."weeks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_claims" ADD CONSTRAINT "reward_claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weeks" ADD CONSTRAINT "weeks_building_id_building_version_buildings_id_version_fk" FOREIGN KEY ("building_id","building_version") REFERENCES "public"."buildings"("id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "practice_bests_board_idx" ON "practice_bests" USING btree ("week_id","score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ranked_runs_board_idx" ON "ranked_runs" USING btree ("week_id","status","score" DESC NULLS LAST,"ticks");