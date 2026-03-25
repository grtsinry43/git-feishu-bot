import { Hono } from "hono";
import { config } from "../config.js";
import { normalizeGitLabEvent } from "./normalize.js";
import { routeEvent } from "../rules/router.js";
import { registerWebhookForProject } from "./gitlab-setup.js";

const gitlab = new Hono();

gitlab.post("/", async (c) => {
  const token = c.req.header("X-Gitlab-Token");

  if (token !== config.gitlab.webhookSecret) {
    console.warn("[GitLab] 拒绝 webhook：Token 无效");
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
        `[GitLab] 检测到新项目创建：${body.path_with_namespace}（id=${projectId}），开始自动注册 webhook`
      );
      registerWebhookForProject(projectId).catch((err) => {
        console.error(`[GitLab] 自动注册项目 webhook 失败：projectId=${projectId}`, err);
      });
    }
    console.log(`[GitLab] 忽略系统事件：${eventName}`);
    // Ignore other system events (user_create, group_create, etc.)
    return c.json({ ok: true });
  }

  if (!objectKind) {
    console.warn("[GitLab] 拒绝 webhook：缺少 object_kind");
    return c.json({ error: "Missing object_kind" }, 400);
  }

  console.log(
    `[GitLab] 收到 webhook：object_kind=${objectKind} event_name=${eventName ?? "-"} project=${body.project?.path_with_namespace ?? "-"} action=${body.object_attributes?.action ?? body.object_attributes?.status ?? body.status ?? "-"}`
  );

  // Fire and forget - handles both System Hook repo events and Project Hook events
  (async () => {
    try {
      const result = await normalizeGitLabEvent(objectKind, body);
      if (!result) {
        console.log(`[GitLab] 此次 webhook 未生成可路由事件：object_kind=${objectKind}`);
        return;
      }
      const events = Array.isArray(result) ? result : [result];
      console.log(`[GitLab] 开始路由 ${events.length} 个标准化事件：object_kind=${objectKind}`);
      for (const event of events) {
        await routeEvent(event);
      }
    } catch (err) {
      console.error("[GitLab] 处理事件时出错：", err);
    }
  })();

  return c.json({ ok: true });
});

export { gitlab };
