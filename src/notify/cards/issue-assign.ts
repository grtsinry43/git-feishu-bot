import type { GitEvent } from "../../types.js";
import { timeAgo } from "./utils.js";

export function buildIssueOpenedCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.labels && p.labels.length > 0) {
    fields.push(`标签：${p.labels.join(", ")}`);
  }

  fields.push(`创建人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "有新的 Issue 需要你关注" },
      template: "blue",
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
            text: { tag: "plain_text", content: "查看 Issue" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}

export function buildIssueClosedCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.labels && p.labels.length > 0) {
    fields.push(`标签：${p.labels.join(", ")}`);
  }

  fields.push(`关闭人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "你关注的 Issue 已被关闭" },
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
            text: { tag: "plain_text", content: "查看 Issue" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}

export function buildIssueAssignCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.labels && p.labels.length > 0) {
    fields.push(`标签：${p.labels.join(", ")}`);
  }

  fields.push(`指派人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "你被指派了一个 Issue" },
      template: "blue",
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
            text: { tag: "plain_text", content: "查看 Issue" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}

export function buildMrAssignCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.sourceBranch && p.targetBranch) {
    fields.push(`\`${p.sourceBranch}\` → \`${p.targetBranch}\``);
  }

  fields.push(`指派人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "你被指派了一个 Merge Request" },
      template: "blue",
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
