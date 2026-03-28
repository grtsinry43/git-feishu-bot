import type { Reply } from "./reply.js";
import { findByFeishuOpenId } from "../store/users.js";
import { getDashboardQuery } from "../services/query/dashboard.js";
import { renderQueryResult } from "../services/query/render.js";

export async function handleDashboard(openId: string, reply: Reply): Promise<void> {
  const bindings = findByFeishuOpenId(openId);
  if (bindings.length === 0) {
    await reply.card(noBindingCard());
    return;
  }

  const result = await getDashboardQuery(openId);
  const content = result.sections.length === 0 && result.errors.length === 0
    ? "当前没有待处理事项。"
    : renderQueryResult(result);

  const card = {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "📊 Dashboard" },
      template: "indigo",
    },
    elements: [
      {
        tag: "markdown",
        content,
      },
    ],
  };

  await reply.card(card);
}

function noBindingCard() {
  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "📊 Dashboard" },
      template: "indigo",
    },
    elements: [
      {
        tag: "markdown",
        content: "请先绑定 Git 账号。\n使用 `/bind github:<用户名>` 或 `/bind gitlab:<用户名>`。",
      },
    ],
  };
}
