import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { config } from "./config.js";
import { getDb } from "./store/db.js";
import { github } from "./webhooks/github.js";
import { gitlab } from "./webhooks/gitlab.js";
import { feishu } from "./commands/handler.js";

const app = new Hono();

// Health check
app.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Webhook routes
app.route("/webhook/github", github);
app.route("/webhook/gitlab", gitlab);
app.route("/webhook/feishu", feishu);

// Initialize database on startup
getDb();

console.log(`[bot] Starting server on port ${config.port}`);

serve({
  fetch: app.fetch,
  port: config.port,
});

console.log(`[bot] Server running at http://localhost:${config.port}`);
console.log(`[bot] GitHub webhook:  POST /webhook/github`);
console.log(`[bot] GitLab webhook:  POST /webhook/gitlab`);
console.log(`[bot] Feishu callback: POST /webhook/feishu`);
console.log(`[bot] Health check:    GET  /health`);
