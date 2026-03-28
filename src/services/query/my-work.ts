import * as github from "../../fetcher/github.js";
import * as gitlab from "../../fetcher/gitlab.js";
import { ageFrom, getBindings } from "./common.js";
import type { QueryResult, QuerySection } from "./types.js";

export async function getMyWorkQuery(openId: string): Promise<QueryResult> {
  const bindings = getBindings(openId);
  const sections: QuerySection[] = [];
  const errors: string[] = [];

  for (const binding of bindings) {
    try {
      if (binding.gitSource === "github" || binding.gitSource === "both") {
        const prs = await github.getMyPRs(binding.gitUsername);
        const reviewRequests = prs.filter((pr) =>
          pr.requested_reviewers?.some((r) => r.login === binding.gitUsername)
        );
        if (reviewRequests.length > 0) {
          sections.push({
            title: `需要审核 (${reviewRequests.length})`,
            items: reviewRequests.slice(0, 5).map((pr) => ({
              refLabel: `#${pr.number}`,
              url: pr.html_url,
              title: pr.title,
              meta: ageFrom(pr.updated_at),
            })),
          });
        }

        const issues = await github.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push({
            title: `分配给我的 Issue (${issues.length})`,
            items: issues.slice(0, 5).map((issue) => ({
              refLabel: `#${issue.number}`,
              url: issue.html_url,
              title: issue.title,
            })),
          });
        }

        const myPRs = prs.filter((pr) => pr.user?.login === binding.gitUsername);
        if (myPRs.length > 0) {
          sections.push({
            title: `我创建的 PR (${myPRs.length})`,
            items: myPRs.slice(0, 5).map((pr) => ({
              refLabel: `#${pr.number}`,
              url: pr.html_url,
              title: pr.title,
              meta: ageFrom(pr.updated_at),
            })),
          });
        }
      }

      if (binding.gitSource === "gitlab" || binding.gitSource === "both") {
        const mrs = await gitlab.getMyMRs(binding.gitUsername);
        const reviewing = mrs.filter((mr) =>
          mr.reviewers?.some((r) => r.username === binding.gitUsername)
        );
        if (reviewing.length > 0) {
          sections.push({
            title: `GitLab 需要审核 (${reviewing.length})`,
            items: reviewing.slice(0, 5).map((mr) => ({
              refLabel: `!${mr.iid}`,
              url: mr.web_url,
              title: mr.title,
              meta: ageFrom(mr.updated_at),
            })),
          });
        }

        const issues = await gitlab.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push({
            title: `GitLab 分配给我的 Issue (${issues.length})`,
            items: issues.slice(0, 5).map((issue) => ({
              refLabel: `#${issue.iid}`,
              url: issue.web_url,
              title: issue.title,
            })),
          });
        }
      }
    } catch (err) {
      console.error(`[query:my] Error fetching for ${binding.gitUsername}:`, err);
      errors.push(`获取 ${binding.gitSource}:${binding.gitUsername} 数据失败`);
    }
  }

  return { sections, errors };
}
