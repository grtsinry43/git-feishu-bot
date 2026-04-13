import { config } from "../config.js";
import { isAdmin, isSuperAdmin, addAdmin, removeAdmin, listAdmins } from "../store/admins.js";
import { getSetting, setSetting } from "../store/settings.js";
import { getCurrentPendingReviewsForDigest, sendDailyDigest } from "../digest/daily.js";
import { sendWeeklyDigest } from "../digest/weekly.js";
import { getDb } from "../store/db.js";
import { events, userMapping, silenceRules } from "../store/schema.js";
import { count } from "drizzle-orm";
import type { Reply } from "./reply.js";
import { getLinkPreviewData } from "../preview/service.js";
import { buildLinkPreviewCard } from "../preview/card.js";
import {
  addDigestIgnoredMr,
  clearDigestPause,
  getDigestIgnoreCandidates,
  getDigestIgnoredMrs,
  getDigestPause,
  parseDigestMrRef,
  parseDurationMs,
  removeDigestIgnoredMr,
  saveDigestIgnoreCandidates,
  setDigestPause,
} from "../digest/settings.js";

export async function handleAdmin(
  openId: string,
  text: string,
  reply: Reply,
  chatId?: string,
  chatType?: string
): Promise<boolean> {
  if (!text.startsWith("/admin")) return false;

  // Check admin permission
  if (!isAdmin(openId)) {
    await reply.text("无权限。此指令仅管理员可用。");
    return true;
  }

  const args = text.slice("/admin".length).trim();

  // /admin digest [myself]
  if (args === "digest" || args === "digest myself") {
    const isPrivate = args === "digest myself";
    await reply.text(isPrivate ? "正在生成日报，将私信发送给你..." : "正在触发日报...");
    sendDailyDigest(isPrivate ? openId : undefined, { force: true }).catch((err) =>
      console.error("[admin] Digest error:", err)
    );
    return true;
  }

  if (args === "weekly" || args === "weekly myself") {
    const isPrivate = args === "weekly myself";
    await reply.text(isPrivate ? "正在生成周报，将私信发送给你..." : "正在触发周报...");
    sendWeeklyDigest(isPrivate ? openId : undefined).catch((err) =>
      console.error("[admin] Weekly digest error:", err)
    );
    return true;
  }

  const ignoreMrLsMatch = args.match(/^digest-ignore-mr\s+ls$/i);
  if (ignoreMrLsMatch) {
    const pendingReviews = await getCurrentPendingReviewsForDigest();
    if (pendingReviews.length === 0) {
      await reply.text("当前日报里没有可忽略的待审核 MR。");
      return true;
    }

    saveDigestIgnoreCandidates(openId, pendingReviews);

    const lines = ["当前日报待审核 MR："];
    for (const [index, item] of pendingReviews.slice(0, 30).entries()) {
      lines.push(
        `${index + 1}. [${item.source}] ${item.repo}#${item.number} · ${item.waitDays}d · ${item.title}`
      );
    }
    if (pendingReviews.length > 30) {
      lines.push(`... 还有 ${pendingReviews.length - 30} 条`);
    }
    lines.push("");
    lines.push("用法：/admin digest-ignore-mr pick <序号>");
    await reply.text(lines.join("\n"));
    return true;
  }

  const ignoreMrListMatch = args.match(/^digest-ignore-mr\s+list$/i);
  if (ignoreMrListMatch) {
    const rules = getDigestIgnoredMrs();
    if (rules.length === 0) {
      await reply.text("当前没有被日报忽略的 MR。");
      return true;
    }

    const lines = ["当前被日报忽略的 MR："];
    for (const rule of rules) {
      const expires = rule.expiresAt ? `，到期：${rule.expiresAt}` : "，永久";
      lines.push(`- ${rule.source}:${rule.repo}#${rule.number}${expires}`);
    }
    await reply.text(lines.join("\n"));
    return true;
  }

  const ignoreMrPickMatch = args.match(/^digest-ignore-mr\s+pick\s+(\d+)$/i);
  if (ignoreMrPickMatch) {
    const index = Number(ignoreMrPickMatch[1]) - 1;
    const candidates = getDigestIgnoreCandidates(openId);
    const selected = candidates[index];

    if (!selected) {
      await reply.text("序号无效。请先执行 /admin digest-ignore-mr ls，再用 pick 选择。");
      return true;
    }

    addDigestIgnoredMr({
      source: selected.source,
      repo: selected.repo,
      number: selected.number,
      url: selected.url,
      title: selected.title,
      createdBy: openId,
    });
    await reply.text(`已忽略日报中的 MR：${selected.source}:${selected.repo}#${selected.number}`);
    return true;
  }

  const ignoreMrMatch = args.match(/^digest-ignore-mr\s+(.+)$/i);
  if (ignoreMrMatch) {
    const ref = parseDigestMrRef(ignoreMrMatch[1]);
    if (!ref) {
      await reply.text(
        "格式不正确。用法：/admin digest-ignore-mr <MR链接>\n或：/admin digest-ignore-mr <github|gitlab>:<repo>#<number>"
      );
      return true;
    }

    addDigestIgnoredMr({ ...ref, createdBy: openId });
    await reply.text(`已忽略日报中的 MR：${ref.source}:${ref.repo}#${ref.number}`);
    return true;
  }

  const unignoreMrMatch = args.match(/^digest-unignore-mr\s+(.+)$/i);
  if (unignoreMrMatch) {
    const ref = parseDigestMrRef(unignoreMrMatch[1]);
    if (!ref) {
      await reply.text(
        "格式不正确。用法：/admin digest-unignore-mr <MR链接>\n或：/admin digest-unignore-mr <github|gitlab>:<repo>#<number>"
      );
      return true;
    }

    const removed = removeDigestIgnoredMr(ref);
    await reply.text(
      removed
        ? `已恢复日报提醒：${ref.source}:${ref.repo}#${ref.number}`
        : "未找到对应的日报忽略 MR 规则。"
    );
    return true;
  }

  if (args === "digest-pause") {
    const pause = getDigestPause();
    await reply.text(
      pause
        ? `当前日报已暂停，结束时间：${pause.endAt}`
        : "当前没有暂停日报。用法：/admin digest-pause <3d|12h|1w>"
    );
    return true;
  }

  if (args === "digest-pause off") {
    const pause = getDigestPause();
    if (!pause) {
      await reply.text("当前没有暂停日报。");
      return true;
    }

    clearDigestPause();
    await reply.text("已恢复自动日报。");
    return true;
  }

  const digestPauseMatch = args.match(/^digest-pause\s+(\S+)$/i);
  if (digestPauseMatch) {
    const durationMs = parseDurationMs(digestPauseMatch[1]);
    if (!durationMs) {
      await reply.text("格式不正确。用法：/admin digest-pause <3d|12h|1w>");
      return true;
    }

    const pause = setDigestPause(durationMs, openId);
    await reply.text(`已暂停自动日报，结束时间：${pause.endAt}`);
    return true;
  }

  // /admin setgroup — must be sent in a group chat
  if (args === "setgroup") {
    if (chatType !== "group" || !chatId) {
      await reply.text("请在群聊中发送此指令，机器人会自动识别群 ID。");
      return true;
    }
    setSetting("digest_chat_id", chatId);
    await reply.text(`已设置日报群：${chatId}\n后续日报将发送到此群。`);
    return true;
  }

  // /admin source <github|gitlab|both>
  const sourceMatch = args.match(/^digest-source\s+(github|gitlab|both)$/i);
  if (sourceMatch) {
    const val = sourceMatch[1].toLowerCase();
    setSetting("digest_source", val);
    const label = val === "both" ? "GitHub + GitLab" : val === "github" ? "GitHub" : "GitLab";
    await reply.text(`已设置日报数据来源：${label}`);
    return true;
  }
  if (args === "digest-source") {
    const current = getSetting("digest_source") ?? "both";
    const label = current === "both" ? "GitHub + GitLab" : current === "github" ? "GitHub" : "GitLab";
    await reply.text(`当前日报数据来源：${label}\n\n用法：/admin digest-source <github|gitlab|both>`);
    return true;
  }

  const formatMatch = args.match(/^digest-format\s+(card|image|both)$/i);
  if (formatMatch) {
    const val = formatMatch[1].toLowerCase();
    setSetting("digest_format", val);
    await reply.text(`已设置日报发送格式：${val}`);
    return true;
  }
  if (args === "digest-format") {
    const current = getSetting("digest_format") ?? "card";
    await reply.text(`当前日报发送格式：${current}\n\n用法：/admin digest-format <card|image|both>`);
    return true;
  }

  // /admin config
  if (args === "config") {
    const status = (val: string) => (val ? "✓" : "✗");
    const digestChatId = getSetting("digest_chat_id");
    const digestSource = getSetting("digest_source") ?? "both";
    const digestFormat = getSetting("digest_format") ?? "card";
    const digestPause = getDigestPause();
    const ignoredMrs = getDigestIgnoredMrs();
    const sourceLabel = digestSource === "both" ? "GitHub + GitLab" : digestSource === "github" ? "GitHub" : "GitLab";
    const lines = [
      "当前配置状态：",
      `GitHub Webhook Secret: ${status(config.github.webhookSecret)}`,
      `GitHub Token: ${status(config.github.token)}`,
      `GitHub Org: ${config.github.org || "✗ 未设置"}`,
      `GitLab Webhook Secret: ${status(config.gitlab.webhookSecret)}`,
      `GitLab Token: ${status(config.gitlab.token)}`,
      `GitLab URL: ${config.gitlab.url}`,
      `GitLab CF Access Client ID: ${status(config.gitlab.accessClientId)}`,
      `GitLab CF Access Client Secret: ${status(config.gitlab.accessClientSecret)}`,
      `Feishu App ID: ${status(config.feishu.appId)}`,
      `Feishu Encrypt Key: ${status(config.feishu.encryptKey)}`,
      `日报群: ${digestChatId ? `${status(digestChatId)} (${digestChatId})` : "✗ 未设置，使用 /admin setgroup"}`,
      `日报来源: ${sourceLabel}`,
      `日报格式: ${digestFormat}`,
      `日报暂停: ${digestPause ? `✓ 到 ${digestPause.endAt}` : "✗ 未暂停"}`,
      `日报忽略 MR: ${ignoredMrs.length} 条`,
      `Redis URL: ${status(config.redis.url)}`,
      `Timezone: ${config.timezone}`,
      `Port: ${config.port}`,
      `Super Admins: ${config.adminOpenIds.length} 人`,
    ];
    await reply.text(lines.join("\n"));
    return true;
  }

  // /admin stats
  if (args === "stats") {
    const db = getDb();
    const [eventCount] = db.select({ count: count() }).from(events).all();
    const [userCount] = db.select({ count: count() }).from(userMapping).all();
    const [ruleCount] = db.select({ count: count() }).from(silenceRules).all();
    const dbAdmins = listAdmins();

    const lines = [
      "系统统计：",
      `事件记录：${eventCount.count} 条`,
      `用户绑定：${userCount.count} 个`,
      `静默规则：${ruleCount.count} 条`,
      `管理员：${config.adminOpenIds.length} (超管) + ${dbAdmins.length} (授权)`,
    ];
    await reply.text(lines.join("\n"));
    return true;
  }

  const previewMatch = args.match(/^preview\s+(https?:\/\/\S+)$/i);
  if (previewMatch) {
    try {
      const data = await getLinkPreviewData(previewMatch[1]);
      await reply.card(buildLinkPreviewCard(data));
    } catch (err) {
      await reply.text(err instanceof Error ? err.message : String(err));
    }
    return true;
  }

  // /admin add <open_id> — super admin only
  const addMatch = args.match(/^add\s+(ou_\S+)$/);
  if (addMatch) {
    if (!isSuperAdmin(openId)) {
      await reply.text("仅超级管理员可授权其他管理员。");
      return true;
    }
    const targetId = addMatch[1];
    addAdmin(targetId, openId);
    await reply.text(`已授权管理员：${targetId}`);
    return true;
  }

  // /admin remove <open_id> — super admin only
  const removeMatch = args.match(/^remove\s+(ou_\S+)$/);
  if (removeMatch) {
    if (!isSuperAdmin(openId)) {
      await reply.text("仅超级管理员可取消授权。");
      return true;
    }
    const targetId = removeMatch[1];
    removeAdmin(targetId);
    await reply.text(`已取消管理员：${targetId}`);
    return true;
  }

  // /admin list
  if (args === "list") {
    const dbAdmins = listAdmins();
    const lines = ["管理员列表：", "", "超级管理员（环境变量）："];
    for (const id of config.adminOpenIds) {
      lines.push(`  • ${id}`);
    }
    if (dbAdmins.length > 0) {
      lines.push("", "授权管理员：");
      for (const a of dbAdmins) {
        lines.push(`  • ${a.feishuOpenId}（授权人：${a.grantedBy}）`);
      }
    }
    await reply.text(lines.join("\n"));
    return true;
  }

  // /admin help or unknown
  const helpLines = [
    "管理员指令：",
    "/admin digest          手动触发日报（发群）",
    "/admin digest myself   手动触发日报（私信自己）",
    "/admin weekly          手动触发周报（发群）",
    "/admin weekly myself   手动触发周报（私信自己）",
    "/admin digest-ignore-mr ls        列出当前日报待审核 MR",
    "/admin digest-ignore-mr pick <n>  按序号忽略某个 MR",
    "/admin digest-ignore-mr list      查看已忽略的 MR",
    "/admin digest-ignore-mr <ref>     直接忽略某个 MR",
    "/admin digest-unignore-mr <ref>   恢复某个 MR 的日报提醒",
    "/admin digest-pause <3d|12h|1w>   暂停自动日报",
    "/admin digest-pause off           恢复自动日报",
    "/admin setgroup    设置日报群（在群里发）",
    "/admin digest-source  日报来源(github/gitlab/both)",
    "/admin digest-format  日报格式(card/image/both)",
    "/admin preview <url>  预览链接卡片",
    "/admin config      查看配置状态",
    "/admin stats       系统统计",
    "/admin add <id>    授权管理员（超管）",
    "/admin remove <id> 取消授权（超管）",
    "/admin list        查看管理员列表",
  ];
  await reply.text(helpLines.join("\n"));
  return true;
}
