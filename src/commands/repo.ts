import type { Reply } from "./reply.js";
import { getRepoQuery } from "../services/query/repo.js";
import { renderQueryResult } from "../services/query/render.js";

export async function handleRepo(input: string, reply: Reply): Promise<void> {
  const result = await getRepoQuery(input);
  const content = result.sections.length === 0 && result.errors.length === 0
    ? "没有找到该仓库的最近活动。"
    : renderQueryResult(result);

  await reply.card({
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "📦 仓库活动" },
      template: "green",
    },
    elements: [{ tag: "markdown", content }],
  });
}
