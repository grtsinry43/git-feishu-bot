import { Hono } from "hono";
import { serve } from "@hono/node-server";
import cron from "node-cron";
import { config } from "./config.js";
import { getDb } from "./store/db.js";
import { github } from "./webhooks/github.js";
import { gitlab } from "./webhooks/gitlab.js";
import { feishu } from "./commands/handler.js";
import { preview } from "./preview/http.js";
import { getRedis } from "./queue/redis.js";
import { startAggregateWorker } from "./queue/aggregator.js";
import { getDeferredUserIds, flushDeferred } from "./queue/deferred.js";
import { getActiveRules } from "./store/rules.js";
import { sendDailyDigest } from "./digest/daily.js";
import { sendWeeklyDigest } from "./digest/weekly.js";

const app = new Hono();

// Health check
app.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Webhook routes
app.route("/webhook/github", github);
app.route("/webhook/gitlab", gitlab);
app.route("/webhook/feishu", feishu);
app.route("/api/preview", preview);

// Initialize database on startup
getDb();

// Initialize Redis + BullMQ
try {
  getRedis();
  startAggregateWorker();
  console.log("[bot] Redis + BullMQ initialized");
} catch (err) {
  console.error("[bot] Failed to initialize Redis/BullMQ:", err);
  console.log("[bot] Continuing without aggregation queue (immediate mode only)");
}

// Cron: Daily digest at 9:30 AM
cron.schedule(
  "30 9 * * *",
  async () => {
    console.log("[cron] Running daily digest...");
    try {
      await sendDailyDigest();
    } catch (err) {
      console.error("[cron] Daily digest failed:", err);
    }
  },
  { timezone: config.timezone }
);

cron.schedule(
  "0 10 * * 1",
  async () => {
    console.log("[cron] Running weekly digest...");
    try {
      await sendWeeklyDigest();
    } catch (err) {
      console.error("[cron] Weekly digest failed:", err);
    }
  },
  { timezone: config.timezone }
);

// Cron: Flush deferred DND events every 15 minutes
cron.schedule(
  "*/15 * * * *",
  async () => {
    try {
      const userIds = await getDeferredUserIds();
      for (const userId of userIds) {
        // Check if the user is still in DND
        const rules = getActiveRules(userId);
        const stillInDnd = rules.some((r) => r.ruleType === "dnd_time");
        if (!stillInDnd) {
          const count = await flushDeferred(userId);
          if (count > 0) {
            console.log(`[cron] Flushed ${count} deferred events for ${userId}`);
          }
        }
      }
    } catch (err) {
      console.error("[cron] Deferred flush error:", err);
    }
  },
  { timezone: config.timezone }
);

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
console.log(`[bot] Daily digest:    9:30 AM ${config.timezone}`);
