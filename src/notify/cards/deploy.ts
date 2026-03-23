import type { GitEvent } from "../../types.js";
import { timeAgo } from "./utils.js";

export function buildDeploySuccessCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}** — ${p.environment ?? "unknown"}`,
  ];

  fields.push(`部署人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "环境部署已完成" },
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
            text: { tag: "plain_text", content: "查看部署" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}

export function buildDeployFailedCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}** — ${p.environment ?? "unknown"}`,
  ];

  fields.push(`部署人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "环境部署失败" },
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
            text: { tag: "plain_text", content: "查看部署" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}
