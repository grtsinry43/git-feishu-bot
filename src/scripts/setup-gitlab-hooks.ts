/**
 * One-time setup script: register project-level webhooks for all GitLab projects.
 *
 * Usage: pnpm tsx src/scripts/setup-gitlab-hooks.ts
 *
 * System Hook handles: merge_request, push
 * Project Hooks handle: issue, note (comments/@mentions)
 *
 * After initial setup, new projects are auto-registered via the
 * project_create System Hook event.
 */
import "../config.js";
import { registerWebhookForAllProjects } from "../webhooks/gitlab-setup.js";

registerWebhookForAllProjects()
  .then(() => {
    console.log("Setup complete.");
    process.exit(0);
  })
  .catch((err) => {
    console.error("Setup failed:", err);
    process.exit(1);
  });
