import type { Reply } from "./reply.js";
import { findByFeishuOpenId } from "../store/users.js";
import { getIssueQuery } from "../services/query/issue.js";
import { renderQueryResult } from "../services/query/render.js";

export async function handleIssue(openId: string, reply: Reply): Promise<void> {
  const bindings = findByFeishuOpenId(openId);
  if (bindings.length === 0) {
    await reply.card({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: "plain_text", content: "📌 Issue 列表" },
        template: "wathet",
      },
      elements: [{ tag: "markdown", content: "请先绑定 Git 账号。" }],
    });
    return;
  }

  const result = await getIssueQuery(openId);
  const content = result.sections.length === 0 && result.errors.length === 0
    ? "当前没有分配给你的 Open Issue。"
    : renderQueryResult(result);

  await reply.card({
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "📌 Issue 列表" },
      template: "wathet",
    },
    elements: [{ tag: "markdown", content }],
  });
}
