-- Idempotent on purpose: production already had some of these objects from an earlier `db:push`.
DO $$ BEGIN CREATE TYPE "public"."plan_tier" AS ENUM('free', 'pro', 'team'); EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
ALTER TYPE "public"."calendar_provider" ADD VALUE IF NOT EXISTS 'outlook';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "circle_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"avatar_seed" text NOT NULL,
	"is_focusing" boolean DEFAULT false NOT NULL,
	"current_subject" text,
	"active_session_ends_at" timestamp with time zone,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "co_focus_circles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creator_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"invite_code" text NOT NULL,
	"circle_focus_minutes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendar_events" DROP CONSTRAINT IF EXISTS "calendar_events_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "calendar_events" DROP CONSTRAINT IF EXISTS "calendar_events_linked_session_id_sessions_id_fk";
--> statement-breakpoint
ALTER TABLE "calendar_events" DROP CONSTRAINT IF EXISTS "calendar_events_linked_task_id_tasks_id_fk";
--> statement-breakpoint
ALTER TABLE "consent_events" DROP CONSTRAINT IF EXISTS "consent_events_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "fenced_hours" DROP CONSTRAINT IF EXISTS "fenced_hours_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "fenced_hours" DROP CONSTRAINT IF EXISTS "fenced_hours_fence_id_fences_id_fk";
--> statement-breakpoint
ALTER TABLE "fences" DROP CONSTRAINT IF EXISTS "fences_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "projects" DROP CONSTRAINT IF EXISTS "projects_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_fence_id_fences_id_fk";
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_linked_task_id_tasks_id_fk";
--> statement-breakpoint
ALTER TABLE "streaks" DROP CONSTRAINT IF EXISTS "streaks_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_project_id_projects_id_fk";
--> statement-breakpoint
ALTER TABLE "calendar_connections" ADD COLUMN IF NOT EXISTS "push_channel_id" text;--> statement-breakpoint
ALTER TABLE "calendar_connections" ADD COLUMN IF NOT EXISTS "push_resource_id" text;--> statement-breakpoint
ALTER TABLE "calendar_connections" ADD COLUMN IF NOT EXISTS "push_channel_token_hash" text;--> statement-breakpoint
ALTER TABLE "calendar_connections" ADD COLUMN IF NOT EXISTS "push_channel_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "occurrence_index" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "plan_tier" "plan_tier" DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE "circle_members" DROP CONSTRAINT IF EXISTS "circle_members_circle_id_co_focus_circles_id_fk", ADD CONSTRAINT "circle_members_circle_id_co_focus_circles_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."co_focus_circles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_members" DROP CONSTRAINT IF EXISTS "circle_members_user_id_users_id_fk", ADD CONSTRAINT "circle_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "co_focus_circles" DROP CONSTRAINT IF EXISTS "co_focus_circles_creator_user_id_users_id_fk", ADD CONSTRAINT "co_focus_circles_creator_user_id_users_id_fk" FOREIGN KEY ("creator_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_circle_members_circle_user" ON "circle_members" USING btree ("circle_id","user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_circle_members_circle" ON "circle_members" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_circle_members_user" ON "circle_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_circles_invite_code" ON "co_focus_circles" USING btree ("invite_code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_circles_creator" ON "co_focus_circles" USING btree ("creator_user_id");--> statement-breakpoint
ALTER TABLE "calendar_events" DROP CONSTRAINT IF EXISTS "calendar_events_user_id_users_id_fk", ADD CONSTRAINT "calendar_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" DROP CONSTRAINT IF EXISTS "calendar_events_linked_session_id_sessions_id_fk", ADD CONSTRAINT "calendar_events_linked_session_id_sessions_id_fk" FOREIGN KEY ("linked_session_id") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" DROP CONSTRAINT IF EXISTS "calendar_events_linked_task_id_tasks_id_fk", ADD CONSTRAINT "calendar_events_linked_task_id_tasks_id_fk" FOREIGN KEY ("linked_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_events" DROP CONSTRAINT IF EXISTS "consent_events_user_id_users_id_fk", ADD CONSTRAINT "consent_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fenced_hours" DROP CONSTRAINT IF EXISTS "fenced_hours_user_id_users_id_fk", ADD CONSTRAINT "fenced_hours_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fenced_hours" DROP CONSTRAINT IF EXISTS "fenced_hours_fence_id_fences_id_fk", ADD CONSTRAINT "fenced_hours_fence_id_fences_id_fk" FOREIGN KEY ("fence_id") REFERENCES "public"."fences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fences" DROP CONSTRAINT IF EXISTS "fences_user_id_users_id_fk", ADD CONSTRAINT "fences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" DROP CONSTRAINT IF EXISTS "projects_user_id_users_id_fk", ADD CONSTRAINT "projects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_user_id_users_id_fk", ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_fence_id_fences_id_fk", ADD CONSTRAINT "sessions_fence_id_fences_id_fk" FOREIGN KEY ("fence_id") REFERENCES "public"."fences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_linked_task_id_tasks_id_fk", ADD CONSTRAINT "sessions_linked_task_id_tasks_id_fk" FOREIGN KEY ("linked_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streaks" DROP CONSTRAINT IF EXISTS "streaks_user_id_users_id_fk", ADD CONSTRAINT "streaks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_parent_task_id_tasks_id_fk", ADD CONSTRAINT "tasks_parent_task_id_tasks_id_fk" FOREIGN KEY ("parent_task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_user_id_users_id_fk", ADD CONSTRAINT "tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_project_id_projects_id_fk", ADD CONSTRAINT "tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_calendar_connections_push_channel" ON "calendar_connections" USING btree ("push_channel_id") WHERE "calendar_connections"."push_channel_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_calendar_events_user_start_end" ON "calendar_events" USING btree ("user_id","start_at","end_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_consent_events_user_created" ON "consent_events" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_sessions_user_status_completed" ON "sessions" USING btree ("user_id","status","completed_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_tasks_user_updated_id" ON "tasks" USING btree ("user_id","updated_at","id");