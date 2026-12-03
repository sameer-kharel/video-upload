ALTER TABLE "workspaces" ADD COLUMN "public_link_code" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_public_link_code_unique" UNIQUE("public_link_code");