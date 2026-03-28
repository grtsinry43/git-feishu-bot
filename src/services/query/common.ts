import { findByFeishuOpenId } from "../../store/users.js";
import { timeAgo } from "../../notify/cards/utils.js";

export function getBindings(openId: string) {
  return findByFeishuOpenId(openId);
}

export function ageFrom(timestamp: string): string {
  return timeAgo(timestamp);
}

export function moreCount(total: number, shown: number): number | undefined {
  return total > shown ? total - shown : undefined;
}
