interface DigestData {
  date: string;
  mergedMRs: { repo: string; number?: number; title: string; url: string; actor: string }[];
  pendingReviews: { repo: string; number?: number; title: string; url: string; waitDays: number }[];
  failedPipelines: { repo: string; title: string; url: string; actor: string }[];
  stats: { pushes: number; merges: number; reviews: number; comments: number };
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
    `MR 合并：${data.stats.merges}`,
    `代码审核：${data.stats.reviews}`,
    `评论：${data.stats.comments}`,
  ];
  sections.push({
    tag: "markdown",
    content: `**📈 昨日活跃度**\n${statsLines.join(" · ")}`,
  });

  // Handle empty digest
  if (
    data.mergedMRs.length === 0 &&
    data.pendingReviews.length === 0 &&
    data.failedPipelines.length === 0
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
