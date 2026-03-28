import type { Reply } from "./reply.js";
import { findByFeishuOpenId } from "../store/users.js";
import { getMrQuery } from "../services/query/mr.js";
import { renderQueryResult } from "../services/query/render.js";

export async function handleMr(openId: string, args: string, reply: Reply): Promise<void> {
  const bindings = findByFeishuOpenId(openId);
  if (bindings.length === 0) {
    await reply.card({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: "plain_text", content: "🔀 MR 列表" },
        template: "orange",
      },
      elements: [
        { tag: "markdown", content: "请先绑定 Git 账号。" },
      ],
    });
    return;
  }

  const isStale = args.trim().toLowerCase() === "stale";
  const result = await getMrQuery(openId, { staleOnly: isStale });
  const content = result.sections.length === 0 && result.errors.length === 0
    ? isStale ? "没有滞留超过 3 天的 MR。" : "当前没有 Open MR。"
    : renderQueryResult(result);

  await reply.card({
    config: { wide_screen_mode: true },
    header: {
      title: {
        tag: "plain_text",
        content: isStale ? "🔀 滞留 MR" : "🔀 MR 列表",
      },
      template: "orange",
    },
    elements: [
      { tag: "markdown", content },
    ],
  });
}
