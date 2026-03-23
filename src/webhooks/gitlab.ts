import { Hono } from "hono";
import { config } from "../config.js";
import { normalizeGitLabEvent } from "./normalize.js";
import { routeEvent } from "../rules/router.js";
import { registerWebhookForProject } from "./gitlab-setup.js";

const gitlab = new Hono();

gitlab.post("/", async (c) => {
  const token = c.req.header("X-Gitlab-Token");

  if (token !== config.gitlab.webhookSecret) {
    return c.json({ error: "Invalid token" }, 401);
  }

  const body = await c.req.json();

  // System Hook sends event_name for system-level events (project_create, etc.)
  // Project Hook / repo events on System Hook send object_kind
  const eventName = body.event_name as string | undefined;
  const objectKind = body.object_kind as string | undefined;

  // Handle system-level events from System Hook
  if (eventName && !objectKind) {
    // Auto-register webhook when a new project is created
    if (eventName === "project_create") {
      const projectId = body.project_id as number;
      console.log(
        `[gitlab] New project created: ${body.path_with_namespace} (id=${projectId}), registering webhook...`
      );
      registerWebhookForProject(projectId).catch((err) => {
        console.error(`[gitlab] Failed to register webhook for project ${projectId}:`, err);
      });
    }
    // Ignore other system events (user_create, group_create, etc.)
    return c.json({ ok: true });
  }

  if (!objectKind) {
    return c.json({ error: "Missing object_kind" }, 400);
  }

  // Fire and forget - handles both System Hook repo events and Project Hook events
  (async () => {
    try {
      const result = normalizeGitLabEvent(objectKind, body);
      if (!result) return;
      const events = Array.isArray(result) ? result : [result];
      for (const event of events) {
        await routeEvent(event);
      }
    } catch (err) {
      console.error("[gitlab] Error processing event:", err);
    }
  })();

  return c.json({ ok: true });
});

export { gitlab };
