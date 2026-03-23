import { sendCard } from "../notify/client.js";
import { findByFeishuOpenId } from "../store/users.js";
import { queryEvents } from "../store/events.js";
import * as github from "../fetcher/github.js";
import * as gitlab from "../fetcher/gitlab.js";
import { timeAgo } from "../notify/cards/utils.js";

export async function handleDashboard(openId: string): Promise<void> {
  const bindings = findByFeishuOpenId(openId);
  if (bindings.length === 0) {
    await sendCard(openId, noBindingCard());
    return;
  }

  const sections: string[] = [];

  // Fetch open PRs/MRs for each binding
  for (const binding of bindings) {
    try {
      if (binding.gitSource === "github" || binding.gitSource === "both") {
        const prs = await github.getMyPRs(binding.gitUsername);
        if (prs.length > 0) {
          sections.push(`**GitHub Open PRs** (${prs.length})`);
          for (const pr of prs.slice(0, 5)) {
            const age = timeAgo(pr.created_at);
            sections.push(`• [#${pr.number}](${pr.html_url}) ${pr.title} — ${age}`);
          }
          if (prs.length > 5) sections.push(`_...还有 ${prs.length - 5} 个_`);
        }

        const issues = await github.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push(`\n**GitHub Open Issues** (${issues.length})`);
          for (const issue of issues.slice(0, 5)) {
            sections.push(`• [#${issue.number}](${issue.html_url}) ${issue.title}`);
          }
          if (issues.length > 5) sections.push(`_...还有 ${issues.length - 5} 个_`);
        }
      }

      if (binding.gitSource === "gitlab" || binding.gitSource === "both") {
        const mrs = await gitlab.getMyMRs(binding.gitUsername);
        if (mrs.length > 0) {
          sections.push(`\n**GitLab Open MRs** (${mrs.length})`);
          for (const mr of mrs.slice(0, 5)) {
            const age = timeAgo(mr.created_at);
            sections.push(`• [!${mr.iid}](${mr.web_url}) ${mr.title} — ${age}`);
          }
          if (mrs.length > 5) sections.push(`_...还有 ${mrs.length - 5} 个_`);
        }

        const issues = await gitlab.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push(`\n**GitLab Open Issues** (${issues.length})`);
          for (const issue of issues.slice(0, 5)) {
            sections.push(`• [#${issue.iid}](${issue.web_url}) ${issue.title}`);
          }
          if (issues.length > 5) sections.push(`_...还有 ${issues.length - 5} 个_`);
        }
      }
    } catch (err) {
      console.error(`[dashboard] Error fetching for ${binding.gitUsername}:`, err);
      sections.push(`_获取 ${binding.gitSource}:${binding.gitUsername} 数据失败_`);
    }
  }

  if (sections.length === 0) {
    sections.push("当前没有待处理事项。");
  }

  const card = {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "📊 Dashboard" },
      template: "indigo",
    },
    elements: [
      {
        tag: "markdown",
        content: sections.join("\n"),
      },
    ],
  };

  await sendCard(openId, card);
}

function noBindingCard() {
  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "📊 Dashboard" },
      template: "indigo",
    },
    elements: [
      {
        tag: "markdown",
        content: "请先绑定 Git 账号。\n使用 `/bind github:<用户名>` 或 `/bind gitlab:<用户名>`。",
      },
    ],
  };
}
