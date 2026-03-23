import type { GitEvent } from "../types.js";
import { getActiveRules } from "../store/rules.js";
import { deferEvent } from "../queue/deferred.js";
import { config } from "../config.js";

/**
 * Check if an event should be silenced for a given user.
 * Returns true if the event should NOT be delivered.
 * DND events are deferred (stored for later delivery) rather than dropped.
 */
export async function checkSilence(
  feishuOpenId: string,
  event: GitEvent
): Promise<boolean> {
  const rules = getActiveRules(feishuOpenId);
  if (rules.length === 0) return false;

  for (const rule of rules) {
    const value = JSON.parse(rule.ruleValue);

    switch (rule.ruleType) {
      case "mute_repo": {
        if (event.repo.name === value.repo) {
          return true;
        }
        break;
      }
      case "mute_event": {
        if (event.eventType === value.event_type) {
          return true;
        }
        break;
      }
      case "dnd_time": {
        if (isInDndWindow(value.start, value.end, value.timezone ?? config.timezone)) {
          // Defer the event instead of dropping it
          await deferEvent(feishuOpenId, event);
          return true;
        }
        break;
      }
    }
  }

  return false;
}

function isInDndWindow(
  start: string,
  end: string,
  timezone: string
): boolean {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = parseInt(parts.find((p) => p.type === "hour")!.value, 10);
  const minute = parseInt(parts.find((p) => p.type === "minute")!.value, 10);
  const nowMinutes = hour * 60 + minute;

  const [startH, startM] = start.split(":").map(Number);
  const [endH, endM] = end.split(":").map(Number);
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  if (startMinutes <= endMinutes) {
    // Same day: e.g., 09:00 - 17:00
    return nowMinutes >= startMinutes && nowMinutes < endMinutes;
  } else {
    // Overnight: e.g., 22:00 - 08:00
    return nowMinutes >= startMinutes || nowMinutes < endMinutes;
  }
}
