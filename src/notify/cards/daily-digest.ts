import type { DailyDigestData } from "../../digest/types.js";

function shortRepoName(repo: string): string {
  const parts = repo.split("/");
  if (parts.length >= 2) {
    return parts.slice(-2).join("/");
  }
  return repo;
}

function compactMetric(label: string, value: number): string {
  return `**${value}** ${label}`;
}

export function buildDailyDigestCard(data: DailyDigestData): Record<string, any> {
  const sections: any[] = [];
  const hasAnyActivity =
    data.stats.pushes > 0 ||
    data.stats.merges > 0 ||
    data.stats.reviewRequests > 0 ||
    data.stats.approvals > 0 ||
    data.stats.comments > 0 ||
    data.stats.issueOpened > 0 ||
    data.stats.issueAssigned > 0 ||
    data.stats.issueClosed > 0 ||
    data.stats.mrOpened > 0 ||
    data.stats.mrAssigned > 0 ||
    data.stats.deploySuccess > 0 ||
    data.stats.deployFailed > 0 ||
    data.stats.pipelineFailed > 0;

  const topLine = [
    compactMetric("Push", data.stats.pushes),
    compactMetric("合并", data.stats.merges),
    compactMetric("待审", data.pendingReviews.length),
    compactMetric("失败流水线", data.stats.pipelineFailed),
  ].join(" · ");

  const reviewLine = [
    compactMetric("审核请求", data.stats.reviewRequests),
    compactMetric("审核通过", data.stats.approvals),
    compactMetric("评论/@", data.stats.comments),
  ].join(" · ");

  const mrLine = [
    compactMetric("MR 打开", data.stats.mrOpened),
    compactMetric("MR 指派", data.stats.mrAssigned),
  ].join(" · ");

  const issueLine = [
    compactMetric("Issue 打开", data.stats.issueOpened),
    compactMetric("Issue 指派", data.stats.issueAssigned),
    compactMetric("Issue 关闭", data.stats.issueClosed),
  ].join(" · ");

  const deliveryLine = [
    compactMetric("部署成功", data.stats.deploySuccess),
    compactMetric("部署失败", data.stats.deployFailed),
  ].join(" · ");

  sections.push({
    tag: "markdown",
    content: [
      `**概览**  ${topLine}`,
      `审查：${reviewLine}`,
      `变更：${mrLine}`,
      `Issue：${issueLine}`,
      `交付：${deliveryLine}`,
    ].join("\n"),
  });

  // Yesterday's merged MRs
  if (data.mergedMRs.length > 0) {
    const lines = data.mergedMRs.slice(0, 10).map(
      (mr) => `• **${shortRepoName(mr.repo)}#${mr.number ?? ""}** ${mr.title} · ${mr.actor}`
    );
    if (data.mergedMRs.length > 10) {
      lines.push(`_...还有 ${data.mergedMRs.length - 10} 个_`);
    }
    sections.push({
      tag: "markdown",
      content: `**已合并 MR · ${data.mergedMRs.length}**\n${lines.join("\n")}`,
    });
  }

  // Pending reviews (highlight stale ones)
  if (data.pendingReviews.length > 0) {
    const lines = data.pendingReviews.slice(0, 10).map((pr) => {
      const staleTag = pr.waitDays > 3 ? " 🔴" : pr.waitDays > 1 ? " 🟡" : "";
      return `• [${shortRepoName(pr.repo)}#${pr.number ?? ""}](${pr.url}) ${pr.title} · ${pr.waitDays} 天${staleTag}`;
    });
    if (data.pendingReviews.length > 10) {
      lines.push(`_...还有 ${data.pendingReviews.length - 10} 个_`);
    }
    sections.push({
      tag: "markdown",
      content: `**待审核 MR · ${data.pendingReviews.length}**\n${lines.join("\n")}`,
    });
  }

  // Failed pipelines
  if (data.failedPipelines.length > 0) {
    const lines = data.failedPipelines.slice(0, 5).map(
      (p) => `• **${shortRepoName(p.repo)}** ${p.title} · ${p.actor}`
    );
    sections.push({
      tag: "markdown",
      content: `**失败 Pipeline · ${data.failedPipelines.length}**\n${lines.join("\n")}`,
    });
  }

  // Handle empty digest
  if (
    !hasAnyActivity &&
    data.pendingReviews.length === 0
  ) {
    sections.unshift({
      tag: "markdown",
      content: "昨日没有显著活动。",
    });
  }

  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: `📰 每日摘要 ${data.date}` },
      template: "turquoise",
    },
    elements: sections,
  };
}
