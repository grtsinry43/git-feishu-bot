import { Hono } from "hono";
import { config } from "../config.js";
import { handleBind } from "./bind.js";
import { handleHelp } from "./help.js";
import { handleDashboard } from "./dashboard.js";
import { handleMy } from "./my.js";
import { handleMr } from "./mr.js";
import { handleIssue } from "./issue.js";
import { handleCi } from "./ci.js";
import { handleRepo } from "./repo.js";
import { handleMute } from "./mute.js";
import { handleAdmin } from "./admin.js";
import { getBotOpenId } from "../notify/client.js";
import { decryptFeishuEvent } from "./decrypt.js";
import { createReply } from "./reply.js";
import { getLinkPreviewData } from "../preview/service.js";
import { buildLinkPreviewCard } from "../preview/card.js";

const feishu = new Hono();

feishu.post("/", async (c) => {
  let body = await c.req.json();

  // Decrypt if encrypted
  if (body.encrypt && config.feishu.encryptKey) {
    try {
      body = decryptFeishuEvent(body.encrypt, config.feishu.encryptKey);
    } catch (err) {
      console.error("[feishu-cmd] Failed to decrypt event:", err);
      return c.json({ error: "Decryption failed" }, 400);
    }
  }

  // URL verification challenge
  if (body.type === "url_verification") {
    return c.json({ challenge: body.challenge });
  }

  // Verify token
  const token = (body.token ?? body.header?.token) as string | undefined;
  if (token && token !== config.feishu.verificationToken) {
    return c.json({ error: "Invalid verification token" }, 401);
  }

  // Schema v2.0 event
  const header = body.header;
  const event = body.event;

  if (!header || !event) {
    return c.json({ ok: true });
  }

  const eventType = header.event_type as string;

  if (eventType === "url.preview.get") {
    try {
      const url = event.context?.url as string | undefined;
      if (!url) {
        return c.json({
          inline: {
            i18n_title: {
              zh_cn: "链接预览失败：缺少 URL",
            },
          },
        });
      }

      const data = await getLinkPreviewData(url);
      return c.json({
        inline: {
          i18n_title: {
            zh_cn: `${data.repo}${data.number ? `#${data.number}` : ""} · ${data.title}`,
          },
          url: {
            pc: data.url,
            ios: data.url,
            android: data.url,
            web: data.url,
            copy_url: data.url,
          },
        },
        card: {
          type: "raw",
          data: buildLinkPreviewCard(data),
        },
      });
    } catch (err) {
      console.error("[feishu-preview] Failed to build link preview:", err);
      return c.json({
        inline: {
          i18n_title: {
            zh_cn: "暂不支持该链接预览",
          },
        },
      });
    }
  }

  // Only handle incoming messages
  if (eventType !== "im.message.receive_v1") {
    return c.json({ ok: true });
  }

  const message = event.message;
  if (!message || message.message_type !== "text") {
    return c.json({ ok: true });
  }

  const senderId = event.sender?.sender_id?.open_id as string | undefined;
  if (!senderId) {
    return c.json({ ok: true });
  }

  const chatId = message.chat_id as string | undefined;
  const chatType = message.chat_type as string | undefined; // "p2p" or "group"

  // In group chats, only respond when the bot is @mentioned
  if (chatType === "group") {
    const mentions = (message.mentions ?? []) as { id?: { open_id?: string } }[];
    let botMentioned = false;
    try {
      const botOpenId = await getBotOpenId();
      botMentioned = mentions.some((m) => m.id?.open_id === botOpenId);
    } catch (err) {
      console.error("[feishu-cmd] Failed to get bot open_id:", err);
    }
    if (!botMentioned) {
      return c.json({ ok: true });
    }
  }

  // Parse the text content
  let textContent: string;
  try {
    const content = JSON.parse(message.content as string);
    textContent = (content.text as string) ?? "";
  } catch {
    return c.json({ ok: true });
  }

  // Strip @bot mention prefix
  textContent = textContent.replace(/@_user_\d+\s*/g, "").trim();

  // Build context-aware reply (group → reply in group, p2p → reply in p2p)
  const reply = createReply(senderId, chatId, chatType);

  // Route command - fire and forget
  (async () => {
    try {
      if (textContent.startsWith("/help") || textContent === "帮助") {
        await handleHelp(senderId, reply);
        return;
      }

      if (textContent === "/whoami") {
        const info = [`你的 Open ID：${senderId}`];
        if (chatType === "group" && chatId) {
          info.push(`当前群 Chat ID：${chatId}`);
        }
        await reply.text(info.join("\n"));
        return;
      }

      if (textContent.startsWith("/admin")) {
        const handled = await handleAdmin(senderId, textContent, reply, chatId, chatType);
        if (handled) return;
      }

      if (textContent.startsWith("/dashboard")) {
        await handleDashboard(senderId, reply);
        return;
      }

      if (textContent.startsWith("/my")) {
        await handleMy(senderId, reply);
        return;
      }

      if (textContent.startsWith("/mr")) {
        const args = textContent.slice(3).trim();
        await handleMr(senderId, args, reply);
        return;
      }

      if (textContent.startsWith("/issue")) {
        await handleIssue(senderId, reply);
        return;
      }

      if (textContent.startsWith("/ci")) {
        await handleCi(senderId, reply);
        return;
      }

      if (textContent.startsWith("/repo")) {
        const args = textContent.slice(5).trim();
        await handleRepo(args, reply);
        return;
      }

      // Mute/unmute/dnd/settings commands
      if (
        textContent.startsWith("/mute") ||
        textContent.startsWith("/unmute") ||
        textContent.startsWith("/dnd") ||
        textContent === "/settings"
      ) {
        const handled = await handleMute(senderId, textContent, reply);
        if (handled) return;
      }

      // Bind/unbind/status commands
      const handled = await handleBind(senderId, textContent, reply);
      if (!handled) {
        await reply.text("未知指令。发送 /help 查看使用帮助。");
      }
    } catch (err) {
      console.error("[feishu-cmd] Error handling command:", err);
    }
  })();

  return c.json({ ok: true });
});

export { feishu };
