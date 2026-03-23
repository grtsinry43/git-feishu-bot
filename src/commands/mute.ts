import { sendText } from "../notify/client.js";
import {
  addSilenceRule,
  removeSilenceRule,
  getActiveRules,
  clearAllRules,
  type SilenceRuleType,
} from "../store/rules.js";

/**
 * Handle /mute, /unmute, /dnd, /settings commands.
 * Returns true if the command was handled.
 */
export async function handleMute(
  openId: string,
  text: string
): Promise<boolean> {
  const cmd = text.trim();

  // /mute repo:<name>
  const muteRepoMatch = cmd.match(/^\/mute\s+repo:(.+)$/i);
  if (muteRepoMatch) {
    const repo = muteRepoMatch[1].trim();
    addSilenceRule({
      feishuOpenId: openId,
      ruleType: "mute_repo",
      ruleValue: { repo },
    });
    await sendText(openId, `已屏蔽仓库：${repo}\n不再接收该仓库的通知。`);
    return true;
  }

  // /mute event:<type>
  const muteEventMatch = cmd.match(/^\/mute\s+event:(.+)$/i);
  if (muteEventMatch) {
    const eventType = muteEventMatch[1].trim();
    addSilenceRule({
      feishuOpenId: openId,
      ruleType: "mute_event",
      ruleValue: { event_type: eventType },
    });
    await sendText(openId, `已屏蔽事件类型：${eventType}`);
    return true;
  }

  // /unmute repo:<name>
  const unmuteRepoMatch = cmd.match(/^\/unmute\s+repo:(.+)$/i);
  if (unmuteRepoMatch) {
    const repo = unmuteRepoMatch[1].trim();
    const count = removeSilenceRule(openId, "mute_repo", { repo });
    await sendText(openId, count > 0 ? `已取消屏蔽仓库：${repo}` : `未找到该仓库的屏蔽规则。`);
    return true;
  }

  // /unmute event:<type>
  const unmuteEventMatch = cmd.match(/^\/unmute\s+event:(.+)$/i);
  if (unmuteEventMatch) {
    const eventType = unmuteEventMatch[1].trim();
    const count = removeSilenceRule(openId, "mute_event", { event_type: eventType });
    await sendText(openId, count > 0 ? `已取消屏蔽事件：${eventType}` : `未找到该事件的屏蔽规则。`);
    return true;
  }

  // /unmute all
  if (cmd === "/unmute all") {
    const count = clearAllRules(openId);
    await sendText(openId, count > 0 ? `已清除所有 ${count} 条静默规则。` : "没有活跃的静默规则。");
    return true;
  }

  // /dnd <start>-<end> — e.g., /dnd 22:00-08:00
  const dndMatch = cmd.match(/^\/dnd\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/i);
  if (dndMatch) {
    const start = dndMatch[1];
    const end = dndMatch[2];
    addSilenceRule({
      feishuOpenId: openId,
      ruleType: "dnd_time",
      ruleValue: { start, end },
    });
    await sendText(openId, `已设置勿扰时段：${start} - ${end}\n此期间通知将暂存，勿扰结束后自动补发。`);
    return true;
  }

  // /dnd off
  if (cmd === "/dnd off") {
    const rules = getActiveRules(openId);
    let removed = 0;
    for (const rule of rules) {
      if (rule.ruleType === "dnd_time") {
        const value = JSON.parse(rule.ruleValue);
        removeSilenceRule(openId, "dnd_time", value);
        removed++;
      }
    }
    await sendText(openId, removed > 0 ? "已关闭勿扰模式。" : "当前没有设置勿扰时段。");
    return true;
  }

  // /settings — show current rules
  if (cmd === "/settings") {
    const rules = getActiveRules(openId);
    if (rules.length === 0) {
      await sendText(openId, "当前没有设置任何静默规则。");
      return true;
    }

    const lines: string[] = ["当前静默规则："];
    for (const rule of rules) {
      const value = JSON.parse(rule.ruleValue);
      switch (rule.ruleType) {
        case "mute_repo":
          lines.push(`• 屏蔽仓库：${value.repo}`);
          break;
        case "mute_event":
          lines.push(`• 屏蔽事件：${value.event_type}`);
          break;
        case "dnd_time":
          lines.push(`• 勿扰时段：${value.start} - ${value.end}`);
          break;
        default:
          lines.push(`• ${rule.ruleType}: ${rule.ruleValue}`);
      }
    }
    await sendText(openId, lines.join("\n"));
    return true;
  }

  return false;
}
