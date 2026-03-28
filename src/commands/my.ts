import type { Reply } from "./reply.js";
import { findByFeishuOpenId } from "../store/users.js";
import { getMyWorkQuery } from "../services/query/my-work.js";
import { renderQueryResult } from "../services/query/render.js";

export async function handleMy(openId: string, reply: Reply): Promise<void> {
  const bindings = findByFeishuOpenId(openId);
  if (bindings.length === 0) {
    await reply.card({
      config: { wide_screen_mode: true },
      header: {
        title: { tag: "plain_text", content: "📋 我的待办" },
        template: "blue",
      },
      elements: [
        {
          tag: "markdown",
          content: "请先绑定 Git 账号。使用 `/bind github:<用户名>`。",
        },
      ],
    });
    return;
  }

  const result = await getMyWorkQuery(openId);
  const content = result.sections.length === 0 && result.errors.length === 0
    ? "当前没有待办事项。"
    : renderQueryResult(result);

  await reply.card({
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "📋 我的待办" },
      template: "blue",
    },
    elements: [
      {
        tag: "markdown",
        content,
      },
    ],
  });
}
