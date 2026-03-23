import type { GitEvent } from "../../types.js";
import { timeAgo } from "./utils.js";

export function buildReviewRequestCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.sourceBranch && p.targetBranch) {
    fields.push(`\`${p.sourceBranch}\` → \`${p.targetBranch}\``);
  }

  const stats: string[] = [];
  if (p.additions !== undefined) stats.push(`+${p.additions}`);
  if (p.deletions !== undefined) stats.push(`-${p.deletions}`);
  if (p.changedFiles !== undefined) stats.push(`${p.changedFiles} files`);
  if (stats.length > 0) {
    fields.push(stats.join(" · "));
  }

  fields.push(`请求人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "你有新的代码审核请求" },
      template: "orange",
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
            text: { tag: "plain_text", content: "查看 MR" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}
