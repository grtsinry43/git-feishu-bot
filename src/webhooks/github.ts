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
    console.warn("[GitHub] 拒绝 webhook：签名无效");
    return c.json({ error: "Invalid signature" }, 401);
  }

  const eventName = c.req.header("X-GitHub-Event");
  if (!eventName) {
    console.warn("[GitHub] 拒绝 webhook：缺少 X-GitHub-Event");
    return c.json({ error: "Missing X-GitHub-Event header" }, 400);
  }

  // Respond immediately, process async
  const body = JSON.parse(rawBody);
  console.log(
    `[GitHub] 收到 webhook：event=${eventName} action=${body.action ?? body.deployment_status?.state ?? body.workflow_run?.conclusion ?? "-"} repo=${body.repository?.full_name ?? "-"}`
  );

  // Fire and forget
  (async () => {
    try {
      const event = normalizeGitHubEvent(eventName, body);
      if (event) {
        console.log(`[GitHub] 开始路由标准化事件：type=${event.eventType} id=${event.id}`);
        await routeEvent(event);
      } else {
        console.log(`[GitHub] 此次 webhook 未生成可路由事件：event=${eventName}`);
      }
    } catch (err) {
      console.error("[GitHub] 处理事件时出错：", err);
    }
  })();

  return c.json({ ok: true });
});

export { github };
