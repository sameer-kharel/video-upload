-- Supabase publishes the "public" schema through its Data API (REST/GraphQL).
-- Row level security with no policies blocks that API for every table, so the
-- only way to the data is through this app. The app connects as the tables'
-- owner, which RLS doesn't apply to, so nothing changes for it. Harmless on
-- Neon, PGlite and plain Postgres.
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "verification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workspaces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workspace_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "videos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_chunks" ENABLE ROW LEVEL SECURITY;
