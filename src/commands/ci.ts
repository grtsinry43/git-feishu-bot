import type { Reply } from "./reply.js";
import { findByFeishuOpenId } from "../store/users.js";
import { getCiQuery } from "../services/query/ci.js";
import { renderQueryResult } from "../services/query/render.js";

export async function handleCi(openId: string, reply: Reply): Promise<void> {
  const bindings = findByFeishuOpenId(openId);
  if (bindings.length === 0) {
    await reply.card({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: "plain_text", content: "🚦 CI 状态" },
        template: "red",
      },
      elements: [{ tag: "markdown", content: "请先绑定 Git 账号。" }],
    });
    return;
  }

  const result = await getCiQuery(openId);
  const content = result.sections.length === 0 && result.errors.length === 0
    ? "当前没有运行中或失败的相关流水线。"
    : renderQueryResult(result);

  await reply.card({
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "🚦 CI 状态" },
      template: "red",
    },
    elements: [{ tag: "markdown", content }],
  });
}
