import type { GitEvent } from "../../types.js";
import { timeAgo } from "./utils.js";

export function buildMrMergedCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.sourceBranch && p.targetBranch) {
    fields.push(`\`${p.sourceBranch}\` → \`${p.targetBranch}\``);
  }

  fields.push(`合并人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "你的 MR 已被合并" },
      template: "purple",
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

export function buildMrClosedCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.sourceBranch && p.targetBranch) {
    fields.push(`\`${p.sourceBranch}\` → \`${p.targetBranch}\``);
  }

  fields.push(`关闭人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "你的 MR 已被关闭" },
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
            text: { tag: "plain_text", content: "查看 MR" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}

export function buildMrOpenedCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.sourceBranch && p.targetBranch) {
    fields.push(`\`${p.sourceBranch}\` → \`${p.targetBranch}\``);
  }

  fields.push(`创建人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "有新的 Merge Request 需要你关注" },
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

export function buildMrApprovedCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `**${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""}`,
  ];

  if (p.sourceBranch && p.targetBranch) {
    fields.push(`\`${p.sourceBranch}\` → \`${p.targetBranch}\``);
  }

  fields.push(`审批人：${p.approver ?? event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "你的 MR 已通过审批" },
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
            text: { tag: "plain_text", content: "查看 MR" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}

export function buildMrCommentedCard(event: GitEvent): Record<string, any> {
  const p = event.payload;
  const fields: string[] = [
    `在 **${event.repo.name}#${p.number ?? ""}** ${p.title ?? ""} 中`,
  ];

  if (p.commentBody) {
    const snippet =
      p.commentBody.length > 200
        ? p.commentBody.slice(0, 200) + "..."
        : p.commentBody;
    fields.push(`"${snippet}"`);
  }

  fields.push(`评论人：${event.actor.username} · ${timeAgo(event.timestamp)}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "你的 MR 收到了新评论" },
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
            text: { tag: "plain_text", content: "查看评论" },
            url: p.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}
