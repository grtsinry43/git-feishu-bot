import * as github from "../../fetcher/github.js";
import * as gitlab from "../../fetcher/gitlab.js";
import { queryEvents } from "../../store/events.js";
import type { QueryResult, QuerySection } from "./types.js";

function eventTitle(eventType: string): string {
  switch (eventType) {
    case "review_requested":
      return "收到 review request";
    case "mr_merged":
      return "MR 已合并";
    case "mr_closed":
      return "MR 已关闭";
    case "mr_opened":
      return "MR 已打开";
    case "pipeline_failed":
      return "流水线失败";
    case "issue_opened":
      return "Issue 已打开";
    case "issue_closed":
      return "Issue 已关闭";
    case "push":
      return "代码推送";
    default:
      return eventType;
  }
}

export async function getRepoQuery(input: string): Promise<QueryResult> {
  const keyword = input.trim().toLowerCase();
  const sections: QuerySection[] = [];
  const errors: string[] = [];

  if (!keyword) {
    return {
      sections: [],
      errors: ["请提供仓库名。用法：/repo <name>"],
    };
  }

  const recentEvents = queryEvents({ limit: 500 });
  const matchedRepoNames = [...new Set(
    recentEvents
      .map((event) => event.repoName)
      .filter((name): name is string => Boolean(name))
      .filter((name) => name.toLowerCase().includes(keyword))
  )].slice(0, 5);

  for (const repoName of matchedRepoNames) {
    const repoEvents = recentEvents.filter((event) => event.repoName === repoName).slice(0, 8);
    const source = repoEvents[0]?.source;

    let title = repoName;
    let metaItems: string[] = [];
    let repoUrl = repoEvents[0]?.repoUrl ?? "";

    try {
      if (source === "github") {
        const repo = await github.getRepository(repoName);
        title = repo.description ?? repo.full_name;
        repoUrl = repo.html_url;
        metaItems = [
          `default ${repo.default_branch}`,
          `language ${repo.language ?? "unknown"}`,
          `stars ${repo.stargazers_count}`,
          `open issues ${repo.open_issues_count}`,
        ];
      } else if (source === "gitlab") {
        const repo = await gitlab.getProject(repoName);
        title = repo.description ?? repo.name;
        repoUrl = repo.web_url;
        metaItems = [
          `default ${repo.default_branch ?? "-"}`,
          `visibility ${repo.visibility}`,
          `stars ${repo.star_count}`,
          `open issues ${repo.open_issues_count}`,
        ];
      }
    } catch (err) {
      console.error(`[query:repo] Failed to fetch repo detail for ${repoName}:`, err);
    }

    const items = repoEvents.map((event) => ({
      refLabel: eventTitle(event.eventType),
      url: (() => {
        try {
          const payload = JSON.parse(event.payload) as { url?: string; pipelineUrl?: string };
          return payload.pipelineUrl ?? payload.url ?? repoUrl;
        } catch {
          return repoUrl;
        }
      })(),
      title: (() => {
        try {
          const payload = JSON.parse(event.payload) as { title?: string };
          return payload.title ?? repoName;
        } catch {
          return repoName;
        }
      })(),
      meta: `${event.actorUsername ?? "unknown"} · ${new Date(event.timestamp).toLocaleString("zh-CN")}`,
      warning: event.eventType === "pipeline_failed" ? "⚠️" : undefined,
    }));

    const sectionTitle = metaItems.length > 0
      ? `${repoName} · ${metaItems.join(" · ")}`
      : repoName;

    sections.push({
      title: sectionTitle,
      items,
    });
  }

  if (sections.length === 0) {
    errors.push(`没有找到仓库“${input}”的最近活动。`);
  }

  return { sections, errors };
}
