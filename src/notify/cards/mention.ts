import type { GitEvent } from "../../types.js";
import { timeAgo } from "./utils.js";

export function buildMentionCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `在 **${event.repo.name}#${p.number ?? ""}** 中`,
  ];

  if (p.commentBody) {
    // Truncate long comments
    const snippet =
      p.commentBody.length > 200
        ? p.commentBody.slice(0, 200) + "..."
        : p.commentBody;
    fields.push(`"${snippet}"`);
  }

  fields.push(`来自：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "有人在评论中提到了你" },
      template: "green",
    },
    elements: [
      {
        tag: "markdown",
        content: fields.join("\n"),
      },
      {
        tag: "action",
        actions: [
          {
            tag: "button",
            text: { tag: "plain_text", content: "查看详情" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}
