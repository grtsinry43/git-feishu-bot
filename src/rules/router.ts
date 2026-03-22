import type { GitEvent, EventType, RouteResult } from "../types.js";
import { findByGitUsername } from "../store/users.js";
import { saveEvent } from "../store/events.js";
import { sendCard } from "../notify/client.js";
import { buildCard } from "../notify/cards/index.js";

const SUPPORTED_EVENTS: Set<EventType> = new Set([
  "review_requested",
  "issue_assigned",
  "mention",
]);

export async function routeEvent(event: GitEvent): Promise<void> {
  if (!SUPPORTED_EVENTS.has(event.eventType)) {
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

  // Send notifications
  for (const result of results) {
    try {
      const card = buildCard(result.event);
      await sendCard(result.feishuOpenId, card);
      console.log(
        `[router] Sent ${event.eventType} notification to ${result.feishuOpenId}`
      );
    } catch (err) {
      console.error(
        `[router] Failed to send to ${result.feishuOpenId}:`,
        err
      );
    }
  }
}
