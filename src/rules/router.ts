import type { GitEvent, EventType, RouteResult } from "../types.js";
import { findByGitUsername } from "../store/users.js";
import { saveEvent } from "../store/events.js";
import { sendCard } from "../notify/client.js";
import { buildCard } from "../notify/cards/index.js";
import { enqueueBatchEvent } from "../queue/aggregator.js";
import { checkSilence } from "./silence.js";

const IMMEDIATE_EVENTS: Set<EventType> = new Set([
  "review_requested",
  "issue_opened",
  "issue_assigned",
  "issue_closed",
  "mention",
  "mr_assigned",
  "mr_opened",
  "mr_approved",
  "pipeline_failed",
  "deploy_success",
  "deploy_failed",
]);

const BATCHED_EVENTS: Set<EventType> = new Set([
  "mr_merged",
  "mr_closed",
  "mr_commented",
]);

export async function routeEvent(event: GitEvent): Promise<void> {
  const isImmediate = IMMEDIATE_EVENTS.has(event.eventType);
  const isBatched = BATCHED_EVENTS.has(event.eventType);
  const isStoredOnly = event.eventType === "push";

  console.log(
    `[路由] 收到事件：id=${event.id} source=${event.source} type=${event.eventType} actor=${event.actor.username} targets=[${event.targets.join(",") || "-"}] repo=${event.repo.name}`
  );

  if (!isImmediate && !isBatched && !isStoredOnly) {
    console.log(`[路由] 忽略未支持的事件类型：type=${event.eventType} id=${event.id}`);
    return;
  }

  // Persist event
  saveEvent(event);
  console.log(`[路由] 已写入事件记录：id=${event.id}`);

  if (isStoredOnly) {
    console.log(`[路由] 事件仅入库，不发送通知：type=${event.eventType} id=${event.id}`);
    return;
  }

  const results: RouteResult[] = [];

  for (const target of event.targets) {
    const mapping = findByGitUsername(target, event.source);
    if (!mapping) {
      console.log(
        `[路由] 未找到用户绑定：${event.source}:${target}，event=${event.eventType}，id=${event.id}`
      );
      continue;
    }
    console.log(
      `[路由] 已解析通知目标：${event.source}:${target} -> feishuOpenId=${mapping.feishuOpenId}，id=${event.id}`
    );
    results.push({ feishuOpenId: mapping.feishuOpenId, event });
  }

  if (results.length === 0) {
    console.log(`[路由] 没有可投递的通知目标：id=${event.id}`);
    return;
  }

  for (const result of results) {
    try {
      // Check silence rules
      const silenced = await checkSilence(result.feishuOpenId, result.event);
      if (silenced) {
        console.log(
          `[路由] 事件被静默规则拦截：type=${event.eventType} openId=${result.feishuOpenId}`
        );
        continue;
      }

      if (isBatched) {
        // Enqueue for aggregation
        console.log(
          `[路由] 进入聚合队列：id=${event.id} type=${event.eventType} openId=${result.feishuOpenId}`
        );
        await enqueueBatchEvent(result.event, result.feishuOpenId);
      } else {
        // Send immediately
        const card = buildCard(result.event);
        console.log(
          `[路由] 立即发送通知：id=${event.id} type=${event.eventType} openId=${result.feishuOpenId}`
        );
        await sendCard(result.feishuOpenId, card);
        console.log(
          `[路由] 通知发送成功：type=${event.eventType} openId=${result.feishuOpenId}`
        );
      }
    } catch (err) {
      console.error(
        `[路由] 处理通知失败：openId=${result.feishuOpenId}`,
        err
      );
    }
  }
}
