import type { LinkPreviewData } from "./types.js";

function statusLabel(status: string): string {
  return status || "unknown";
}

export function buildLinkPreviewCard(data: LinkPreviewData): Record<string, any> {
  const lines = [
    `**${data.repo}${data.number ? `#${data.number}` : ""}** ${data.title}`,
    `状态：${statusLabel(data.status)}`,
  ];

  if (data.actor) lines.push(`作者/触发人：${data.actor}`);
  if (data.branch) lines.push(`分支：${data.branch}`);
  if (data.updatedAt) lines.push(`更新时间：${data.updatedAt}`);
  if (data.labels && data.labels.length > 0) lines.push(`标签：${data.labels.slice(0, 5).join(" / ")}`);
  if (data.stats && data.stats.length > 0) lines.push(`信息：${data.stats.join(" · ")}`);

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: `链接预览 · ${data.source.toUpperCase()}` },
      template: data.source === "github" ? "indigo" : "orange",
    },
    elements: [
      { tag: "markdown", content: lines.join("\n") },
      {
        tag: "action",
        actions: [
          {
            tag: "button",
            text: { tag: "plain_text", content: "打开链接" },
            url: data.url,
            type: "primary",
          },
        ],
      },
    ],
  };
}
