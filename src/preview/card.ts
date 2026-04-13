import type { LinkPreviewData } from "./types.js";

function statusLabel(status: string): string {
  return status || "unknown";
}

function typeLabel(data: LinkPreviewData): string {
  switch (data.type) {
    case "github_pr":
      return "GitHub PR";
    case "github_issue":
      return "GitHub Issue";
    case "github_repo":
      return "GitHub Repo";
    case "github_run":
      return "GitHub Action";
    case "gitlab_mr":
      return "GitLab MR";
    case "gitlab_issue":
      return "GitLab Issue";
    case "gitlab_repo":
      return "GitLab Repo";
    case "gitlab_pipeline":
      return "GitLab Pipeline";
    default:
      return data.source.toUpperCase();
  }
}

function headerTitle(data: LinkPreviewData): string {
  if (data.number) {
    return `${data.repo}#${data.number}`;
  }
  return data.repo;
}

function headerTemplate(data: LinkPreviewData): string {
  if (data.statusTone === "danger") return "red";
  if (data.statusTone === "warn") return "orange";
  if (data.statusTone === "success") return "green";
  return data.source === "github" ? "indigo" : "orange";
}

function metricField(label: string, value: string | undefined): string | null {
  if (!value) return null;
  return `**${label}**\n${value}`;
}

export function buildLinkPreviewCard(data: LinkPreviewData): Record<string, any> {
  const summaryLines = [
    `**${data.title}**`,
    `${typeLabel(data)} · ${statusLabel(data.status)}`,
  ];

  if (data.description) {
    summaryLines.push(data.description);
  }

  const facts = [
    metricField("状态", statusLabel(data.status)),
    metricField("作者/触发人", data.actor),
    metricField("分支", data.branch),
    metricField("更新时间", data.updatedAt),
  ].filter(Boolean) as string[];

  if (data.labels && data.labels.length > 0) {
    facts.push(`**标签**\n${data.labels.slice(0, 6).join(" / ")}`);
  }

  if (data.stats && data.stats.length > 0) {
    facts.push(`**信息**\n${data.stats.join(" · ")}`);
  }

  const elements: Record<string, any>[] = [
    { tag: "markdown", content: summaryLines.join("\n") },
  ];

  if (facts.length > 0) {
    elements.push({
      tag: "markdown",
      content: facts.join("\n\n"),
    });
  }

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: headerTitle(data) },
      subtitle: { tag: "plain_text", content: typeLabel(data) },
      template: headerTemplate(data),
    },
    elements: [
      ...elements,
      {
        tag: "action",
        actions: [
          {
            tag: "button",
            text: { tag: "plain_text", content: "打开" },
            url: data.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}
