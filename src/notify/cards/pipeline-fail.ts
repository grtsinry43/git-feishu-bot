import type { GitEvent } from "../../types.js";
import { timeAgo } from "./utils.js";

export function buildPipelineFailCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}** — ${p.title ?? "Pipeline"}`,
  ];

  if (p.failedStage) {
    fields.push(`失败阶段：\`${p.failedStage}\``);
  }

  fields.push(`触发人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  const url = p.pipelineUrl ?? p.url;

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "CI Pipeline 运行失败" },
      template: "red",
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
            text: { tag: "plain_text", content: "查看 Pipeline" },
            url,
            type: "primary",
          },
        ],
      },
    ],
  };
}
