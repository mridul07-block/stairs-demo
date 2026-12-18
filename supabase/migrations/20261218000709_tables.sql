CREATE TYPE "public"."staff_role" AS ENUM('owner', 'branch_manager', 'front_desk', 'physio', 'coach', 'marketing');--> statement-breakpoint
CREATE TYPE "public"."service_kind" AS ENUM('physio', 'massage', 'strength', 'nutrition', 'running');--> statement-breakpoint
CREATE TYPE "public"."client_link_purpose" AS ENUM('intake', 'plan');--> statement-breakpoint
CREATE TYPE "public"."client_source" AS ENUM('meta_ad', 'google', 'instagram', 'whatsapp', 'referral', 'walk_in');--> statement-breakpoint
CREATE TYPE "public"."appointment_source" AS ENUM('desk', 'whatsapp', 'sample');--> statement-breakpoint
CREATE TYPE "public"."appointment_status" AS ENUM('booked', 'arrived', 'in_session', 'done', 'cancelled', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."credit_kind" AS ENUM('grant', 'hold', 'release', 'use', 'adjust');--> statement-breakpoint
CREATE TYPE "public"."fee_kind" AS ENUM('late_cancel', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."fee_status" AS ENUM('due', 'paid', 'waived');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('upi', 'card', 'cash', 'link');--> statement-breakpoint
CREATE TYPE "public"."lead_source" AS ENUM('meta_ad', 'google', 'instagram', 'whatsapp', 'referral', 'walk_in');--> statement-breakpoint
CREATE TYPE "public"."lead_stage" AS ENUM('new', 'qualified', 'booked', 'came_in', 'bought', 'lost');--> statement-breakpoint
CREATE TYPE "public"."conversation_state" AS ENUM('bot', 'staff', 'closed');--> statement-breakpoint
CREATE TYPE "public"."message_direction" AS ENUM('in', 'out');--> statement-breakpoint
CREATE TYPE "public"."message_status" AS ENUM('received', 'queued', 'sent', 'delivered', 'read', 'failed', 'not_configured');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('queued', 'running', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "branch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"latitude" double precision,
	"longitude" double precision,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branch_slug_unique" UNIQUE("slug"),
	CONSTRAINT "branch_slug_format" CHECK ("branch"."slug" ~ '^[a-z0-9-]+$')
);
--> statement-breakpoint
ALTER TABLE "branch" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_user_id" uuid,
	"full_name" text NOT NULL,
	"email" text,
	"role" "staff_role" NOT NULL,
	"title" text NOT NULL,
	"senior" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_auth_user_id_unique" UNIQUE("auth_user_id"),
	CONSTRAINT "staff_email_unique" UNIQUE("email"),
	CONSTRAINT "staff_email_lower" CHECK ("staff"."email" = lower("staff"."email"))
);
--> statement-breakpoint
ALTER TABLE "staff" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "staff_branch" (
	"staff_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	CONSTRAINT "staff_branch_staff_id_branch_id_pk" PRIMARY KEY("staff_id","branch_id")
);
--> statement-breakpoint
ALTER TABLE "staff_branch" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "package_type" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"family" text,
	"family_size" integer,
	"validity_days" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "package_type_name_unique" UNIQUE("name"),
	CONSTRAINT "package_type_validity" CHECK ("package_type"."validity_days" between 1 and 1100),
	CONSTRAINT "package_type_family" CHECK (("package_type"."family" is null) = ("package_type"."family_size" is null))
);
--> statement-breakpoint
ALTER TABLE "package_type" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "package_type_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_type_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"line_price_paise" integer NOT NULL,
	CONSTRAINT "package_type_item_once" UNIQUE("package_type_id","service_id"),
	CONSTRAINT "package_type_item_quantity" CHECK ("package_type_item"."quantity" between 1 and 500),
	CONSTRAINT "package_type_item_price" CHECK ("package_type_item"."line_price_paise" >= 0)
);
--> statement-breakpoint
ALTER TABLE "package_type_item" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "service" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"kind" "service_kind" NOT NULL,
	"bookable" boolean DEFAULT true NOT NULL,
	"duration_min" integer DEFAULT 60 NOT NULL,
	"unit" text DEFAULT 'session' NOT NULL,
	"price_paise" integer NOT NULL,
	"tax_bp" integer DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_key_unique" UNIQUE("key"),
	CONSTRAINT "service_price" CHECK ("service"."price_paise" >= 0),
	CONSTRAINT "service_duration" CHECK ("service"."duration_min" between 5 and 480),
	CONSTRAINT "service_tax" CHECK ("service"."tax_bp" between 0 and 10000)
);
--> statement-breakpoint
ALTER TABLE "service" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "client" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"phone" text,
	"wa_user_id" text,
	"home_branch_id" uuid NOT NULL,
	"source" "client_source" DEFAULT 'walk_in' NOT NULL,
	"need" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_phone_unique" UNIQUE("phone"),
	CONSTRAINT "client_wa_user_id_unique" UNIQUE("wa_user_id"),
	CONSTRAINT "client_phone_format" CHECK ("client"."phone" ~ '^\+[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
ALTER TABLE "client" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "client_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"purpose" "client_link_purpose" NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_link_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "client_link" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "leave" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reason" text,
	CONSTRAINT "leave_range" CHECK ("leave"."ends_at" > "leave"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "leave" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "roster" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"start_min" smallint NOT NULL,
	"end_min" smallint NOT NULL,
	CONSTRAINT "roster_weekday" CHECK ("roster"."weekday" between 0 and 6),
	CONSTRAINT "roster_hours" CHECK ("roster"."start_min" >= 0 and "roster"."end_min" <= 1440 and "roster"."end_min" > "roster"."start_min")
);
--> statement-breakpoint
ALTER TABLE "roster" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "staff_service" (
	"staff_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	CONSTRAINT "staff_service_staff_id_service_id_pk" PRIMARY KEY("staff_id","service_id")
);
--> statement-breakpoint
ALTER TABLE "staff_service" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "appointment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "appointment_status" DEFAULT 'booked' NOT NULL,
	"source" "appointment_source" DEFAULT 'desk' NOT NULL,
	"first_visit" boolean DEFAULT false NOT NULL,
	"client_package_id" uuid,
	"price_paise" integer NOT NULL,
	"arrived_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_by" uuid,
	"change_no" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointment_range" CHECK ("appointment"."ends_at" > "appointment"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "appointment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "client_package" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"package_type_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price_paise" integer NOT NULL,
	"sold_by" uuid,
	"sold_at" timestamp with time zone DEFAULT now() NOT NULL,
	"starts_on" date NOT NULL,
	"expires_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_package_price" CHECK ("client_package"."price_paise" >= 0),
	CONSTRAINT "client_package_dates" CHECK ("client_package"."expires_on" >= "client_package"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "client_package" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "credit_entry" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "credit_entry_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"client_package_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"kind" "credit_kind" NOT NULL,
	"delta" integer NOT NULL,
	"appointment_id" uuid,
	"reason" text,
	"actor_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_entry_delta" CHECK (("credit_entry"."kind" = 'grant' and "credit_entry"."delta" > 0)
        or ("credit_entry"."kind" = 'hold' and "credit_entry"."delta" = -1)
        or ("credit_entry"."kind" = 'release' and "credit_entry"."delta" = 1)
        or ("credit_entry"."kind" = 'use' and "credit_entry"."delta" = 0)
        or ("credit_entry"."kind" = 'adjust' and "credit_entry"."delta" <> 0 and "credit_entry"."reason" is not null)),
	CONSTRAINT "credit_entry_visit" CHECK (("credit_entry"."kind" in ('hold', 'release', 'use')) = ("credit_entry"."appointment_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "credit_entry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fee" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"kind" "fee_kind" NOT NULL,
	"amount_paise" integer NOT NULL,
	"status" "fee_status" DEFAULT 'due' NOT NULL,
	"waived_by" uuid,
	"waive_reason" text,
	"settled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fee_appointment_id_unique" UNIQUE("appointment_id"),
	CONSTRAINT "fee_amount" CHECK ("fee"."amount_paise" > 0),
	CONSTRAINT "fee_waiver" CHECK ("fee"."status" <> 'waived' or ("fee"."waived_by" is not null and "fee"."waive_reason" is not null))
);
--> statement-breakpoint
ALTER TABLE "fee" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"client_package_id" uuid,
	"appointment_id" uuid,
	"fee_id" uuid,
	"amount_paise" integer NOT NULL,
	"method" "payment_method" NOT NULL,
	"simulated" boolean DEFAULT false NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"received_by" uuid,
	CONSTRAINT "payment_amount" CHECK ("payment"."amount_paise" > 0),
	CONSTRAINT "payment_for_one_thing" CHECK (num_nonnulls("payment"."client_package_id", "payment"."appointment_id", "payment"."fee_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "payment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "slot_hold" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"holder" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slot_hold_range" CHECK ("slot_hold"."ends_at" > "slot_hold"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "slot_hold" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ad" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"name" text NOT NULL,
	"meta_id" text,
	"code" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ad_meta_id_unique" UNIQUE("meta_id"),
	CONSTRAINT "ad_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "ad" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ad_day" (
	"ad_id" uuid NOT NULL,
	"date_start" date NOT NULL,
	"spend_paise" bigint NOT NULL,
	"impressions" integer NOT NULL,
	"clicks" integer NOT NULL,
	"conversations_started" integer NOT NULL,
	CONSTRAINT "ad_day_ad_id_date_start_pk" PRIMARY KEY("ad_id","date_start")
);
--> statement-breakpoint
ALTER TABLE "ad_day" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "campaign" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"meta_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_meta_id_unique" UNIQUE("meta_id")
);
--> statement-breakpoint
ALTER TABLE "campaign" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lead" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text,
	"phone" text,
	"wa_user_id" text,
	"branch_id" uuid,
	"stage" "lead_stage" DEFAULT 'new' NOT NULL,
	"source" "lead_source" NOT NULL,
	"ad_id" uuid,
	"ctwa_clid" text,
	"simulated" boolean DEFAULT false NOT NULL,
	"wants" text,
	"how_soon" text,
	"been_before" boolean,
	"summary" text,
	"client_id" uuid,
	"assigned_staff_id" uuid,
	"first_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"first_reply_at" timestamp with time zone,
	"lost_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_reply_after_message" CHECK ("lead"."first_reply_at" >= "lead"."first_message_at")
);
--> statement-breakpoint
ALTER TABLE "lead" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "client_exercise" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"staff_id" uuid,
	"dose" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client_exercise" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exercise" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"how" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "exercise_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "exercise" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "intake" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"appointment_id" uuid,
	"answers" jsonb NOT NULL,
	"pain" smallint,
	"warning_signs" text[] DEFAULT '{}'::text[] NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intake_pain" CHECK ("intake"."pain" between 0 and 10)
);
--> statement-breakpoint
ALTER TABLE "intake" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "session_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"appointment_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"first_visit" boolean DEFAULT false NOT NULL,
	"pain" smallint,
	"body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_note_appointment_id_unique" UNIQUE("appointment_id"),
	CONSTRAINT "session_note_pain" CHECK ("session_note"."pain" between 0 and 10)
);
--> statement-breakpoint
ALTER TABLE "session_note" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "conversation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wa_user_id" text,
	"phone" text,
	"display_name" text,
	"client_id" uuid,
	"lead_id" uuid,
	"state" "conversation_state" DEFAULT 'bot' NOT NULL,
	"assigned_staff_id" uuid,
	"step" jsonb,
	"last_inbound_at" timestamp with time zone,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unread" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_wa_user_id_unique" UNIQUE("wa_user_id"),
	CONSTRAINT "conversation_phone_unique" UNIQUE("phone"),
	CONSTRAINT "conversation_someone" CHECK (num_nonnulls("conversation"."wa_user_id", "conversation"."phone") >= 1)
);
--> statement-breakpoint
ALTER TABLE "conversation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "flow_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"conversation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flow_session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "flow_session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"direction" "message_direction" NOT NULL,
	"kind" text DEFAULT 'text' NOT NULL,
	"body" text NOT NULL,
	"payload" jsonb,
	"wa_message_id" text,
	"status" "message_status" NOT NULL,
	"error" text,
	"sent_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_wa_message_id_unique" UNIQUE("wa_message_id")
);
--> statement-breakpoint
ALTER TABLE "message" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "message_template" (
	"key" text PRIMARY KEY NOT NULL,
	"meta_name" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'local' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "message_template" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whatsapp_event" (
	"key" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "whatsapp_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "audit_event" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_event_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_staff_id" uuid,
	"viewing_as_staff_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"detail" jsonb
);
--> statement-breakpoint
ALTER TABLE "audit_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "job" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "job_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"idempotency_key" text NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"locked_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "job_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "job_attempts" CHECK ("job"."attempts" >= 0 and "job"."max_attempts" between 1 and 20)
);
--> statement-breakpoint
ALTER TABLE "job" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "setting" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "setting" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "staff" ADD CONSTRAINT "staff_auth_user_id_users_id_fk" FOREIGN KEY ("auth_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_branch" ADD CONSTRAINT "staff_branch_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_branch" ADD CONSTRAINT "staff_branch_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "package_type_item" ADD CONSTRAINT "package_type_item_package_type_id_package_type_id_fk" FOREIGN KEY ("package_type_id") REFERENCES "public"."package_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "package_type_item" ADD CONSTRAINT "package_type_item_service_id_service_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."service"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client" ADD CONSTRAINT "client_home_branch_id_branch_id_fk" FOREIGN KEY ("home_branch_id") REFERENCES "public"."branch"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_link" ADD CONSTRAINT "client_link_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave" ADD CONSTRAINT "leave_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster" ADD CONSTRAINT "roster_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster" ADD CONSTRAINT "roster_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_service" ADD CONSTRAINT "staff_service_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_service" ADD CONSTRAINT "staff_service_service_id_service_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."service"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_service_id_service_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."service"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_client_package_id_client_package_id_fk" FOREIGN KEY ("client_package_id") REFERENCES "public"."client_package"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_created_by_staff_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_package" ADD CONSTRAINT "client_package_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_package" ADD CONSTRAINT "client_package_package_type_id_package_type_id_fk" FOREIGN KEY ("package_type_id") REFERENCES "public"."package_type"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_package" ADD CONSTRAINT "client_package_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_package" ADD CONSTRAINT "client_package_sold_by_staff_id_fk" FOREIGN KEY ("sold_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_entry" ADD CONSTRAINT "credit_entry_client_package_id_client_package_id_fk" FOREIGN KEY ("client_package_id") REFERENCES "public"."client_package"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_entry" ADD CONSTRAINT "credit_entry_service_id_service_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."service"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_entry" ADD CONSTRAINT "credit_entry_appointment_id_appointment_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_entry" ADD CONSTRAINT "credit_entry_actor_staff_id_staff_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee" ADD CONSTRAINT "fee_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee" ADD CONSTRAINT "fee_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee" ADD CONSTRAINT "fee_appointment_id_appointment_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee" ADD CONSTRAINT "fee_waived_by_staff_id_fk" FOREIGN KEY ("waived_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_client_package_id_client_package_id_fk" FOREIGN KEY ("client_package_id") REFERENCES "public"."client_package"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_appointment_id_appointment_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_fee_id_fee_id_fk" FOREIGN KEY ("fee_id") REFERENCES "public"."fee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_received_by_staff_id_fk" FOREIGN KEY ("received_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slot_hold" ADD CONSTRAINT "slot_hold_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slot_hold" ADD CONSTRAINT "slot_hold_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad" ADD CONSTRAINT "ad_campaign_id_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_day" ADD CONSTRAINT "ad_day_ad_id_ad_id_fk" FOREIGN KEY ("ad_id") REFERENCES "public"."ad"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_ad_id_ad_id_fk" FOREIGN KEY ("ad_id") REFERENCES "public"."ad"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_assigned_staff_id_staff_id_fk" FOREIGN KEY ("assigned_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_exercise" ADD CONSTRAINT "client_exercise_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_exercise" ADD CONSTRAINT "client_exercise_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_exercise" ADD CONSTRAINT "client_exercise_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake" ADD CONSTRAINT "intake_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake" ADD CONSTRAINT "intake_appointment_id_appointment_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_note" ADD CONSTRAINT "session_note_appointment_id_appointment_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_note" ADD CONSTRAINT "session_note_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_note" ADD CONSTRAINT "session_note_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_lead_id_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."lead"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_assigned_staff_id_staff_id_fk" FOREIGN KEY ("assigned_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flow_session" ADD CONSTRAINT "flow_session_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_sent_by_staff_id_staff_id_fk" FOREIGN KEY ("sent_by_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_actor_staff_id_staff_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_viewing_as_staff_id_staff_id_fk" FOREIGN KEY ("viewing_as_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setting" ADD CONSTRAINT "setting_updated_by_staff_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_branch_branch_idx" ON "staff_branch" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "client_branch_idx" ON "client" USING btree ("home_branch_id");--> statement-breakpoint
CREATE INDEX "client_name_idx" ON "client" USING btree (lower("full_name"));--> statement-breakpoint
CREATE INDEX "client_link_client_idx" ON "client_link" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "leave_staff_idx" ON "leave" USING btree ("staff_id","starts_at");--> statement-breakpoint
CREATE INDEX "roster_staff_idx" ON "roster" USING btree ("staff_id","weekday");--> statement-breakpoint
CREATE INDEX "roster_branch_idx" ON "roster" USING btree ("branch_id","weekday");--> statement-breakpoint
CREATE INDEX "staff_service_service_idx" ON "staff_service" USING btree ("service_id");--> statement-breakpoint
CREATE INDEX "appointment_branch_time_idx" ON "appointment" USING btree ("branch_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointment_staff_time_idx" ON "appointment" USING btree ("staff_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointment_client_time_idx" ON "appointment" USING btree ("client_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointment_branch_change_idx" ON "appointment" USING btree ("branch_id","change_no");--> statement-breakpoint
CREATE INDEX "appointment_package_idx" ON "appointment" USING btree ("client_package_id");--> statement-breakpoint
CREATE INDEX "client_package_client_idx" ON "client_package" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "client_package_expiry_idx" ON "client_package" USING btree ("expires_on");--> statement-breakpoint
CREATE INDEX "client_package_branch_idx" ON "client_package" USING btree ("branch_id","sold_at");--> statement-breakpoint
CREATE INDEX "credit_entry_balance_idx" ON "credit_entry" USING btree ("client_package_id","service_id");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_entry_one_hold" ON "credit_entry" USING btree ("appointment_id") WHERE "credit_entry"."kind" = 'hold';--> statement-breakpoint
CREATE UNIQUE INDEX "credit_entry_one_end" ON "credit_entry" USING btree ("appointment_id") WHERE "credit_entry"."kind" in ('use', 'release');--> statement-breakpoint
CREATE INDEX "fee_client_idx" ON "fee" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "fee_branch_status_idx" ON "fee" USING btree ("branch_id","status");--> statement-breakpoint
CREATE INDEX "payment_branch_time_idx" ON "payment" USING btree ("branch_id","received_at");--> statement-breakpoint
CREATE INDEX "payment_client_idx" ON "payment" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "payment_package_idx" ON "payment" USING btree ("client_package_id");--> statement-breakpoint
CREATE INDEX "payment_appointment_idx" ON "payment" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "payment_fee_idx" ON "payment" USING btree ("fee_id");--> statement-breakpoint
CREATE INDEX "slot_hold_staff_idx" ON "slot_hold" USING btree ("staff_id","starts_at");--> statement-breakpoint
CREATE INDEX "slot_hold_holder_idx" ON "slot_hold" USING btree ("holder");--> statement-breakpoint
CREATE INDEX "slot_hold_expiry_idx" ON "slot_hold" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "ad_campaign_idx" ON "ad" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "lead_stage_idx" ON "lead" USING btree ("stage","first_message_at");--> statement-breakpoint
CREATE INDEX "lead_branch_idx" ON "lead" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "lead_ad_idx" ON "lead" USING btree ("ad_id");--> statement-breakpoint
CREATE INDEX "lead_client_idx" ON "lead" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "lead_phone_idx" ON "lead" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "lead_wa_user_idx" ON "lead" USING btree ("wa_user_id");--> statement-breakpoint
CREATE INDEX "client_exercise_client_idx" ON "client_exercise" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "intake_client_idx" ON "intake" USING btree ("client_id","submitted_at");--> statement-breakpoint
CREATE INDEX "session_note_client_idx" ON "session_note" USING btree ("client_id","created_at");--> statement-breakpoint
CREATE INDEX "session_note_staff_idx" ON "session_note" USING btree ("staff_id","created_at");--> statement-breakpoint
CREATE INDEX "conversation_recent_idx" ON "conversation" USING btree ("last_message_at");--> statement-breakpoint
CREATE INDEX "conversation_client_idx" ON "conversation" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "conversation_lead_idx" ON "conversation" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "flow_session_conversation_idx" ON "flow_session" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "message_conversation_idx" ON "message" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "whatsapp_event_pending_idx" ON "whatsapp_event" USING btree ("received_at") WHERE "whatsapp_event"."processed_at" is null;--> statement-breakpoint
CREATE INDEX "audit_event_entity_idx" ON "audit_event" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "audit_event_at_idx" ON "audit_event" USING btree ("at");--> statement-breakpoint
CREATE INDEX "job_due_idx" ON "job" USING btree ("run_at") WHERE "job"."status" = 'queued';