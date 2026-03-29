import { config } from "../config.js";
import { isAdmin, isSuperAdmin, addAdmin, removeAdmin, listAdmins } from "../store/admins.js";
import { getSetting, setSetting } from "../store/settings.js";
import { sendDailyDigest } from "../digest/daily.js";
import { getDb } from "../store/db.js";
import { events, userMapping, silenceRules } from "../store/schema.js";
import { count } from "drizzle-orm";
import type { Reply } from "./reply.js";
import { getLinkPreviewData } from "../preview/service.js";
import { buildLinkPreviewCard } from "../preview/card.js";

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
    sendDailyDigest(isPrivate ? openId : undefined).catch((err) =>
      console.error("[admin] Digest error:", err)
    );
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
