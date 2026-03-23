import { sendCard } from "../notify/client.js";
import { findByFeishuOpenId } from "../store/users.js";
import * as github from "../fetcher/github.js";
import * as gitlab from "../fetcher/gitlab.js";
import { timeAgo } from "../notify/cards/utils.js";

export async function handleMr(openId: string, args: string): Promise<void> {
  const bindings = findByFeishuOpenId(openId);
  if (bindings.length === 0) {
    await sendCard(openId, {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: "plain_text", content: "🔀 MR 列表" },
        template: "orange",
      },
      elements: [
        { tag: "markdown", content: "请先绑定 Git 账号。" },
      ],
    });
    return;
  }

  const isStale = args.trim().toLowerCase() === "stale";
  const sections: string[] = [];
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

  for (const binding of bindings) {
    try {
      if (binding.gitSource === "github" || binding.gitSource === "both") {
        const prs = await github.getMyPRs(binding.gitUsername);
        const filtered = isStale
          ? prs.filter((pr) => Date.now() - new Date(pr.created_at).getTime() > THREE_DAYS_MS)
          : prs;

        if (filtered.length > 0) {
          sections.push(
            isStale
              ? `**GitHub 滞留 PR (>3天)** (${filtered.length})`
              : `**GitHub Open PRs** (${filtered.length})`
          );
          for (const pr of filtered.slice(0, 10)) {
            const age = timeAgo(pr.created_at);
            const staleWarning =
              Date.now() - new Date(pr.created_at).getTime() > THREE_DAYS_MS
                ? " ⚠️"
                : "";
            sections.push(
              `• [#${pr.number}](${pr.html_url}) ${pr.title} — ${age}${staleWarning}`
            );
          }
          if (filtered.length > 10) sections.push(`_...还有 ${filtered.length - 10} 个_`);
        }
      }

      if (binding.gitSource === "gitlab" || binding.gitSource === "both") {
        const mrs = await gitlab.getMyMRs(binding.gitUsername);
        const filtered = isStale
          ? mrs.filter((mr) => Date.now() - new Date(mr.created_at).getTime() > THREE_DAYS_MS)
          : mrs;

        if (filtered.length > 0) {
          sections.push(
            isStale
              ? `\n**GitLab 滞留 MR (>3天)** (${filtered.length})`
              : `\n**GitLab Open MRs** (${filtered.length})`
          );
          for (const mr of filtered.slice(0, 10)) {
            const age = timeAgo(mr.created_at);
            const staleWarning =
              Date.now() - new Date(mr.created_at).getTime() > THREE_DAYS_MS
                ? " ⚠️"
                : "";
            sections.push(
              `• [!${mr.iid}](${mr.web_url}) ${mr.title} — ${age}${staleWarning}`
            );
          }
          if (filtered.length > 10) sections.push(`_...还有 ${filtered.length - 10} 个_`);
        }
      }
    } catch (err) {
      console.error(`[mr] Error fetching for ${binding.gitUsername}:`, err);
      sections.push(`_获取 ${binding.gitSource}:${binding.gitUsername} 数据失败_`);
    }
  }

  if (sections.length === 0) {
    sections.push(isStale ? "没有滞留超过 3 天的 MR。" : "当前没有 Open MR。");
  }

  await sendCard(openId, {
    config: { wide_screen_mode: true },
    header: {
      title: {
        tag: "plain_text",
        content: isStale ? "🔀 滞留 MR" : "🔀 MR 列表",
      },
      template: "orange",
    },
    elements: [
      { tag: "markdown", content: sections.join("\n") },
    ],
  });
}
