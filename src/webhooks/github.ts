import { Hono } from "hono";
import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import { normalizeGitHubEvent } from "./normalize.js";
import { routeEvent } from "../rules/router.js";

const github = new Hono();

function verifySignature(payload: string, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = "sha256=" +
    createHmac("sha256", config.github.webhookSecret)
      .update(payload)
      .digest("hex");
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

github.post("/", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("X-Hub-Signature-256");

  if (!verifySignature(rawBody, signature)) {
    return c.json({ error: "Invalid signature" }, 401);
  }

  const eventName = c.req.header("X-GitHub-Event");
  if (!eventName) {
    return c.json({ error: "Missing X-GitHub-Event header" }, 400);
  }

  // Respond immediately, process async
  const body = JSON.parse(rawBody);

  // Fire and forget
  (async () => {
    try {
      const event = normalizeGitHubEvent(eventName, body);
      if (event) {
        await routeEvent(event);
      }
    } catch (err) {
      console.error("[github] Error processing event:", err);
    }
  })();

  return c.json({ ok: true });
});

export { github };
