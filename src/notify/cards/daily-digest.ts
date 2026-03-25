interface DigestData {
  date: string;
  mergedMRs: { repo: string; number?: number; title: string; url: string; actor: string }[];
  pendingReviews: { repo: string; number?: number; title: string; url: string; waitDays: number }[];
  failedPipelines: { repo: string; title: string; url: string; actor: string }[];
  stats: {
    pushes: number;
    merges: number;
    reviewRequests: number;
    approvals: number;
    comments: number;
    issueOpened: number;
    issueAssigned: number;
    issueClosed: number;
    mrOpened: number;
    mrAssigned: number;
    deploySuccess: number;
    deployFailed: number;
    pipelineFailed: number;
  };
}

export function buildDailyDigestCard(data: DigestData): Record<string, any> {
  const sections: any[] = [];

  // Yesterday's merged MRs
  if (data.mergedMRs.length > 0) {
    const lines = data.mergedMRs.slice(0, 10).map(
      (mr) => `• **${mr.repo}#${mr.number ?? ""}** ${mr.title} (by ${mr.actor})`
    );
    if (data.mergedMRs.length > 10) {
      lines.push(`_...还有 ${data.mergedMRs.length - 10} 个_`);
    }
    sections.push({
      tag: "markdown",
      content: `**✅ 昨日合并 MR (${data.mergedMRs.length})**\n${lines.join("\n")}`,
    });
    sections.push({ tag: "hr" });
  }

  // Pending reviews (highlight stale ones)
  if (data.pendingReviews.length > 0) {
    const lines = data.pendingReviews.slice(0, 10).map((pr) => {
      const staleTag = pr.waitDays > 3 ? " 🔴" : pr.waitDays > 1 ? " 🟡" : "";
      return `• [${pr.repo}#${pr.number ?? ""}](${pr.url}) ${pr.title} — 等待 ${pr.waitDays} 天${staleTag}`;
    });
    if (data.pendingReviews.length > 10) {
      lines.push(`_...还有 ${data.pendingReviews.length - 10} 个_`);
    }
    sections.push({
      tag: "markdown",
      content: `**🔍 待审核 MR (${data.pendingReviews.length})**\n${lines.join("\n")}`,
    });
    sections.push({ tag: "hr" });
  }

  // Failed pipelines
  if (data.failedPipelines.length > 0) {
    const lines = data.failedPipelines.slice(0, 5).map(
      (p) => `• **${p.repo}** ${p.title} (by ${p.actor})`
    );
    sections.push({
      tag: "markdown",
      content: `**❌ 失败的 Pipeline (${data.failedPipelines.length})**\n${lines.join("\n")}`,
    });
    sections.push({ tag: "hr" });
  }

  // Activity stats
  const statsLines = [
    `Push：${data.stats.pushes}`,
    `MR 合并：${data.stats.merges}`,
    `审核请求：${data.stats.reviewRequests}`,
    `审核通过：${data.stats.approvals}`,
    `MR 打开：${data.stats.mrOpened}`,
    `MR 指派：${data.stats.mrAssigned}`,
    `Issue 打开：${data.stats.issueOpened}`,
    `Issue 指派：${data.stats.issueAssigned}`,
    `Issue 关闭：${data.stats.issueClosed}`,
    `评论/@提及：${data.stats.comments}`,
    `部署成功：${data.stats.deploySuccess}`,
    `部署失败：${data.stats.deployFailed}`,
    `Pipeline 失败：${data.stats.pipelineFailed}`,
  ];
  sections.push({
    tag: "markdown",
    content: `**📈 昨日活跃度**\n${statsLines.join("\n")}`,
  });

  // Handle empty digest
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
      title: { tag: "plain_text", content: `📰 每日摘要 — ${data.date}` },
      template: "turquoise",
    },
    elements: sections,
  };
}
