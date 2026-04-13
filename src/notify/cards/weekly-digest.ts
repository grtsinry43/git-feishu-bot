import type { WeeklyDigestData } from "../../digest/types.js";

function shortRepoName(repo: string): string {
  const parts = repo.split("/");
  return parts.length >= 2 ? parts.slice(-2).join("/") : repo;
}

function compactMetric(label: string, value: number): string {
  return `**${value}** ${label}`;
}

export function buildWeeklyDigestCard(data: WeeklyDigestData): Record<string, any> {
  const elements: any[] = [
    {
      tag: "markdown",
      content: [
        `**概览** ${compactMetric("Push", data.stats.pushes)} · ${compactMetric("合并", data.stats.merges)} · ${compactMetric("审核请求", data.stats.reviewRequests)} · ${compactMetric("审核通过", data.stats.approvals)}`,
        `协作：${compactMetric("评论/@", data.stats.comments)} · ${compactMetric("Issue 变更", data.stats.issues)} · ${compactMetric("失败流水线", data.stats.pipelineFailures)}`,
      ].join("\n"),
    },
  ];

  if (data.activeRepos.length > 0) {
    elements.push({
      tag: "markdown",
      content: `**活跃仓库**\n${data.activeRepos
        .map((item) => `• ${shortRepoName(item.repo)} · ${item.count} 次活动`)
        .join("\n")}`,
    });
  }

  if (data.topContributors.length > 0) {
    elements.push({
      tag: "markdown",
      content: `**活跃成员**\n${data.topContributors
        .map((item) => `• ${item.actor} · ${item.count} 次事件`)
        .join("\n")}`,
    });
  }

  if (data.mergedMRs.length > 0) {
    elements.push({
      tag: "markdown",
      content: `**本周合并 MR · ${data.mergedMRs.length}**\n${data.mergedMRs
        .slice(0, 10)
        .map((mr) => `• ${shortRepoName(mr.repo)}#${mr.number ?? ""} ${mr.title} · ${mr.actor}`)
        .join("\n")}`,
    });
  }

  if (data.stalePendingReviews.length > 0) {
    elements.push({
      tag: "markdown",
      content: `**需关注的滞留 MR · ${data.stalePendingReviews.length}**\n${data.stalePendingReviews
        .map((mr) => `• [${shortRepoName(mr.repo)}#${mr.number}](${mr.url}) ${mr.title} · ${mr.waitDays} 天`)
        .join("\n")}`,
    });
  }

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: `📘 每周协作摘要 ${data.dateRange}` },
      template: "blue",
    },
    elements,
  };
}
