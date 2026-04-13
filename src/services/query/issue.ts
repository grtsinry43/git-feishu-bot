import * as github from "../../fetcher/github.js";
import * as gitlab from "../../fetcher/gitlab.js";
import { getBindings, moreCount } from "./common.js";
import type { QueryResult, QuerySection } from "./types.js";

export async function getIssueQuery(openId: string): Promise<QueryResult> {
  const bindings = getBindings(openId);
  const sections: QuerySection[] = [];
  const errors: string[] = [];

  for (const binding of bindings) {
    try {
      if (binding.gitSource === "github" || binding.gitSource === "both") {
        const issues = await github.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push({
            title: `GitHub 分配给我的 Issue (${issues.length})`,
            items: issues.slice(0, 10).map((issue) => ({
              refLabel: `#${issue.number}`,
              url: issue.html_url,
              title: issue.title,
              meta: issue.labels.length > 0 ? issue.labels.map((label) => label.name).join(", ") : undefined,
            })),
            moreCount: moreCount(issues.length, 10),
          });
        }
      }

      if (binding.gitSource === "gitlab" || binding.gitSource === "both") {
        const issues = await gitlab.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push({
            title: `GitLab 分配给我的 Issue (${issues.length})`,
            items: issues.slice(0, 10).map((issue) => ({
              refLabel: `#${issue.iid}`,
              url: issue.web_url,
              title: issue.title,
              meta: issue.labels.length > 0 ? issue.labels.join(", ") : undefined,
            })),
            moreCount: moreCount(issues.length, 10),
          });
        }
      }
    } catch (err) {
      console.error(`[query:issue] Error fetching for ${binding.gitUsername}:`, err);
      errors.push(`获取 ${binding.gitSource}:${binding.gitUsername} Issue 数据失败`);
    }
  }

  return { sections, errors };
}
