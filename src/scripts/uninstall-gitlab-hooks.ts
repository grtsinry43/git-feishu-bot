/**
 * One-time cleanup script: remove project-level webhooks for all GitLab projects
 * that match GITLAB_PROJECT_WEBHOOK_URL.
 *
 * Usage: pnpm tsx src/scripts/uninstall-gitlab-hooks.ts
 */
import "../config.js";
import { unregisterWebhookForAllProjects } from "../webhooks/gitlab-setup.js";

unregisterWebhookForAllProjects()
  .then(() => {
    console.log("Uninstall complete.");
    process.exit(0);
  })
  .catch((err) => {
    console.error("Uninstall failed:", err);
    process.exit(1);
  });
