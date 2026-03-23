import type { GitEvent, EventType, RouteResult } from "../types.js";
import { findByGitUsername } from "../store/users.js";
import { saveEvent } from "../store/events.js";
import { sendCard } from "../notify/client.js";
import { buildCard } from "../notify/cards/index.js";
import { enqueueBatchEvent } from "../queue/aggregator.js";
import { checkSilence } from "./silence.js";

const IMMEDIATE_EVENTS: Set<EventType> = new Set([
  "review_requested",
  "issue_assigned",
  "issue_closed",
  "mention",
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

  if (!isImmediate && !isBatched) {
    return;
  }

  // Persist event
  saveEvent(event);

  const results: RouteResult[] = [];

  for (const target of event.targets) {
    const mapping = findByGitUsername(target, event.source);
    if (!mapping) {
      console.log(
        `[router] No mapping found for ${event.source}:${target}, skipping`
      );
      continue;
    }
    results.push({ feishuOpenId: mapping.feishuOpenId, event });
  }

  for (const result of results) {
    try {
      // Check silence rules
      const silenced = await checkSilence(result.feishuOpenId, result.event);
      if (silenced) {
        console.log(
          `[router] Event ${event.eventType} silenced for ${result.feishuOpenId}`
        );
        continue;
      }

      if (isBatched) {
        // Enqueue for aggregation
        await enqueueBatchEvent(result.event, result.feishuOpenId);
      } else {
        // Send immediately
        const card = buildCard(result.event);
        await sendCard(result.feishuOpenId, card);
        console.log(
          `[router] Sent ${event.eventType} notification to ${result.feishuOpenId}`
        );
      }
    } catch (err) {
      console.error(
        `[router] Failed to process for ${result.feishuOpenId}:`,
        err
      );
    }
  }
}
