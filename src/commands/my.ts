import { sendCard } from "../notify/client.js";
import { findByFeishuOpenId } from "../store/users.js";
import * as github from "../fetcher/github.js";
import * as gitlab from "../fetcher/gitlab.js";
import { timeAgo } from "../notify/cards/utils.js";

export async function handleMy(openId: string): Promise<void> {
  const bindings = findByFeishuOpenId(openId);
  if (bindings.length === 0) {
    await sendCard(openId, {
      config: { wide_screen_mode: true },
      header: {
        title: { tag: "plain_text", content: "📋 我的待办" },
        template: "blue",
      },
      elements: [
        {
          tag: "markdown",
          content: "请先绑定 Git 账号。使用 `/bind github:<用户名>`。",
        },
      ],
    });
    return;
  }

  const sections: string[] = [];

  for (const binding of bindings) {
    try {
      if (binding.gitSource === "github" || binding.gitSource === "both") {
        // PRs where I'm requested as reviewer
        const prs = await github.getMyPRs(binding.gitUsername);
        const reviewRequests = prs.filter((pr) =>
          pr.requested_reviewers?.some((r) => r.login === binding.gitUsername)
        );

        if (reviewRequests.length > 0) {
          sections.push(`**需要审核** (${reviewRequests.length})`);
          for (const pr of reviewRequests.slice(0, 5)) {
            sections.push(`• [#${pr.number}](${pr.html_url}) ${pr.title} — ${timeAgo(pr.updated_at)}`);
          }
        }

        const issues = await github.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push(`\n**分配给我的 Issue** (${issues.length})`);
          for (const issue of issues.slice(0, 5)) {
            sections.push(`• [#${issue.number}](${issue.html_url}) ${issue.title}`);
          }
        }

        // My authored PRs
        const myPRs = prs.filter((pr) => pr.user?.login === binding.gitUsername);
        if (myPRs.length > 0) {
          sections.push(`\n**我创建的 PR** (${myPRs.length})`);
          for (const pr of myPRs.slice(0, 5)) {
            sections.push(`• [#${pr.number}](${pr.html_url}) ${pr.title} — ${timeAgo(pr.updated_at)}`);
          }
        }
      }

      if (binding.gitSource === "gitlab" || binding.gitSource === "both") {
        const mrs = await gitlab.getMyMRs(binding.gitUsername);

        const reviewing = mrs.filter((mr) =>
          mr.reviewers?.some((r) => r.username === binding.gitUsername)
        );
        if (reviewing.length > 0) {
          sections.push(`\n**GitLab 需要审核** (${reviewing.length})`);
          for (const mr of reviewing.slice(0, 5)) {
            sections.push(`• [!${mr.iid}](${mr.web_url}) ${mr.title} — ${timeAgo(mr.updated_at)}`);
          }
        }

        const issues = await gitlab.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push(`\n**GitLab 分配给我的 Issue** (${issues.length})`);
          for (const issue of issues.slice(0, 5)) {
            sections.push(`• [#${issue.iid}](${issue.web_url}) ${issue.title}`);
          }
        }
      }
    } catch (err) {
      console.error(`[my] Error fetching for ${binding.gitUsername}:`, err);
      sections.push(`_获取 ${binding.gitSource}:${binding.gitUsername} 数据失败_`);
    }
  }

  if (sections.length === 0) {
    sections.push("当前没有待办事项。");
  }

  await sendCard(openId, {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: "📋 我的待办" },
      template: "blue",
    },
    elements: [
      {
        tag: "markdown",
        content: sections.join("\n"),
      },
    ],
  });
}
