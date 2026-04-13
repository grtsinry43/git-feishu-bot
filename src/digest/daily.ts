import { config } from "../config.js";
import { queryEvents } from "../store/events.js";
import { sendCard, sendGroupCard, sendImage, sendGroupImage, uploadImage } from "../notify/client.js";
import { buildDailyDigestCard } from "../notify/cards/daily-digest.js";
import { getSetting } from "../store/settings.js";
import * as github from "../fetcher/github.js";
import * as gitlab from "../fetcher/gitlab.js";
import type { DailyDigestData } from "./types.js";
import { renderDailyDigestImage } from "../notify/renderers/daily-image.js";
import {
  isDigestMrIgnored,
  isDigestPausedNow,
  type DigestIgnoreCandidate,
} from "./settings.js";
import type { GitSource } from "../types.js";

type DigestSource = "github" | "gitlab" | "both";
type DigestFormat = "card" | "image" | "both";

export type PendingReview = DigestIgnoreCandidate & {
  source: GitSource;
};

function getDigestSource(): DigestSource {
  const val = getSetting("digest_source");
  if (val === "github" || val === "gitlab") return val;
  return "both";
}

function getDigestFormat(): DigestFormat {
  const val = getSetting("digest_format");
  if (val === "image" || val === "both") return val;
  return "card";
}

function getDateParts(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  return {
    year: Number(parts.find((p) => p.type === "year")?.value),
    month: Number(parts.find((p) => p.type === "month")?.value),
    day: Number(parts.find((p) => p.type === "day")?.value),
  };
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  const minute = Number(parts.find((p) => p.type === "minute")?.value);
  const second = Number(parts.find((p) => p.type === "second")?.value);

  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return asUtc - date.getTime();
}

function getZonedMidnightUtc(date: Date, timeZone: string): Date {
  const { year, month, day } = getDateParts(date, timeZone);
  const utcGuess = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  const offset = getTimeZoneOffsetMs(utcGuess, timeZone);
  return new Date(utcGuess.getTime() - offset);
}

function getYesterdayRange(timeZone: string) {
  const now = new Date();
  const todayStart = getZonedMidnightUtc(now, timeZone);
  const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayEnd = todayStart;
  const date = new Intl.DateTimeFormat("zh-CN", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(yesterdayStart);

  return { yesterdayStart, yesterdayEnd, date };
}

function extractRepoFromGithubUrl(url: string): string {
  const match = url.match(/github\.com\/([^/]+\/[^/]+)/);
  return match?.[1] ?? "";
}

function extractRepoFromGitlabUrl(url: string): string {
  const match = url.match(/https?:\/\/[^/]+\/(.+?)\/-\/merge_requests\/\d+/);
  return match?.[1] ?? "";
}

function pushPendingReview(
  map: Map<string, PendingReview>,
  item: PendingReview
): void {
  const key = `${item.repo}#${item.number ?? item.url}`;
  const existing = map.get(key);
  if (!existing || item.waitDays > existing.waitDays) {
    map.set(key, item);
  }
}

async function fetchPendingReviewsFromApi(
  useGithub: boolean,
  useGitlab: boolean
): Promise<PendingReview[]> {
  const pendingMap = new Map<string, PendingReview>();

  if (useGithub && config.github.token && config.github.org) {
    try {
      const prs = await github.getOrgOpenPRs(config.github.org);
      for (const pr of prs) {
        const createdAt = new Date(pr.created_at).getTime();
        const waitDays = Math.floor((Date.now() - createdAt) / (24 * 60 * 60 * 1000));
        pushPendingReview(pendingMap, {
          source: "github",
          repo: extractRepoFromGithubUrl(pr.html_url),
          number: pr.number,
          title: pr.title,
          url: pr.html_url,
          waitDays,
        });
      }
      console.log(`[日报] 已从 GitHub API 拉取待审核 PR：${prs.length} 条`);
    } catch (err) {
      console.error("[日报] 拉取 GitHub API 待审核 PR 失败：", err);
    }
  }

  if (useGitlab && config.gitlab.token) {
    try {
      const mrs = await gitlab.getOpenMRs();
      for (const mr of mrs) {
        const createdAt = new Date(mr.created_at).getTime();
        const waitDays = Math.floor((Date.now() - createdAt) / (24 * 60 * 60 * 1000));
        pushPendingReview(pendingMap, {
          source: "gitlab",
          repo: extractRepoFromGitlabUrl(mr.web_url),
          number: mr.iid,
          title: mr.title,
          url: mr.web_url,
          waitDays,
        });
      }
      console.log(`[日报] 已从 GitLab API 拉取待审核 MR：${mrs.length} 条`);
    } catch (err) {
      console.error("[日报] 拉取 GitLab API 待审核 MR 失败：", err);
    }
  }

  return [...pendingMap.values()];
}

function derivePendingReviewsFromDb(
  useGithub: boolean,
  useGitlab: boolean
): PendingReview[] {
  const allEvents = queryEvents({ limit: 2000 });
  const closedMRs = new Set(
    allEvents
      .filter((e) => e.eventType === "mr_merged" || e.eventType === "mr_closed")
      .map((e) => {
        const payload = JSON.parse(e.payload);
        return `${e.repoName}#${payload.number}`;
      })
  );

  const pendingMap = new Map<string, PendingReview>();

  for (const e of allEvents) {
    if (e.eventType !== "review_requested") continue;
    if (!useGithub && e.source === "github") continue;
    if (!useGitlab && e.source === "gitlab") continue;

    const payload = JSON.parse(e.payload);
    const key = `${e.repoName}#${payload.number}`;
    if (closedMRs.has(key)) continue;

    const createdAt = new Date(e.timestamp).getTime();
    const waitDays = Math.floor((Date.now() - createdAt) / (24 * 60 * 60 * 1000));

    pushPendingReview(pendingMap, {
      source: e.source,
      repo: e.repoName ?? "",
      number: payload.number,
      title: payload.title ?? "",
      url: payload.url ?? "",
      waitDays,
    });
  }

  console.log(`[日报] 已从事件库推导待审核记录：${pendingMap.size} 条`);
  return [...pendingMap.values()];
}

export async function sendDailyDigest(
  targetOpenId?: string,
  options?: { force?: boolean }
): Promise<void> {
  const chatId = getSetting("digest_chat_id");
  if (!targetOpenId && !chatId) {
    console.log("[日报] 未设置日报群，请先在群里执行 /admin setgroup");
    return;
  }

  if (!targetOpenId && !options?.force && isDigestPausedNow()) {
    console.log("[日报] 当前处于管理员暂停期间，跳过自动日报发送");
    return;
  }

  console.log("[日报] 开始生成日报");

  const source = getDigestSource();
  const useGithub = source === "github" || source === "both";
  const useGitlab = source === "gitlab" || source === "both";
  const { yesterdayStart, yesterdayEnd, date } = getYesterdayRange(config.timezone);

  console.log(
    `[日报] 统计时间范围：${yesterdayStart.toISOString()} <= timestamp < ${yesterdayEnd.toISOString()}，展示日期=${date}`
  );

  const recentEvents = queryEvents({ limit: 2000 });
  const yesterdayEvents = recentEvents.filter((e) => {
    const ts = new Date(e.timestamp).getTime();
    if (!Number.isFinite(ts)) return false;
    if (ts < yesterdayStart.getTime() || ts >= yesterdayEnd.getTime()) return false;
    if (!useGithub && e.source === "github") return false;
    if (!useGitlab && e.source === "gitlab") return false;
    return true;
  });

  console.log(`[日报] 命中昨日事件：${yesterdayEvents.length} 条`);

  const mergedMRs = yesterdayEvents
    .filter((e) => e.eventType === "mr_merged")
    .map((e) => {
      const payload = JSON.parse(e.payload);
      return {
        repo: e.repoName ?? "",
        number: payload.number,
        title: payload.title ?? "",
        url: payload.url ?? "",
        actor: e.actorUsername ?? "unknown",
      };
    });

  const failedPipelines = yesterdayEvents
    .filter((e) => e.eventType === "pipeline_failed")
    .map((e) => {
      const payload = JSON.parse(e.payload);
      return {
        repo: e.repoName ?? "",
        title: payload.title ?? "",
        url: payload.pipelineUrl ?? payload.url ?? "",
        actor: e.actorUsername ?? "unknown",
      };
    });

  const stats = {
    pushes: yesterdayEvents.filter((e) => e.eventType === "push").length,
    merges: mergedMRs.length,
    reviewRequests: yesterdayEvents.filter((e) => e.eventType === "review_requested").length,
    approvals: yesterdayEvents.filter((e) => e.eventType === "mr_approved").length,
    comments: yesterdayEvents.filter(
      (e) => e.eventType === "mr_commented" || e.eventType === "mention"
    ).length,
    issueOpened: yesterdayEvents.filter((e) => e.eventType === "issue_opened").length,
    issueAssigned: yesterdayEvents.filter((e) => e.eventType === "issue_assigned").length,
    issueClosed: yesterdayEvents.filter((e) => e.eventType === "issue_closed").length,
    mrOpened: yesterdayEvents.filter((e) => e.eventType === "mr_opened").length,
    mrAssigned: yesterdayEvents.filter((e) => e.eventType === "mr_assigned").length,
    deploySuccess: yesterdayEvents.filter((e) => e.eventType === "deploy_success").length,
    deployFailed: yesterdayEvents.filter((e) => e.eventType === "deploy_failed").length,
    pipelineFailed: failedPipelines.length,
  };

  const apiPendingReviews = await fetchPendingReviewsFromApi(useGithub, useGitlab);
  const dbPendingReviews = derivePendingReviewsFromDb(useGithub, useGitlab);
  const pendingReviews = mergePendingReviews(dbPendingReviews, apiPendingReviews);

  console.log(
    `[日报] 汇总完成：pushes=${stats.pushes} merged=${mergedMRs.length} pending=${pendingReviews.length} reviewRequests=${stats.reviewRequests} approvals=${stats.approvals} comments=${stats.comments} issueOpened=${stats.issueOpened} issueAssigned=${stats.issueAssigned} issueClosed=${stats.issueClosed} mrOpened=${stats.mrOpened} mrAssigned=${stats.mrAssigned} deploySuccess=${stats.deploySuccess} deployFailed=${stats.deployFailed} pipelineFailed=${stats.pipelineFailed}`
  );

  const digestData: DailyDigestData = {
    date,
    mergedMRs,
    pendingReviews,
    failedPipelines,
    stats,
  };

  try {
    const format = getDigestFormat();

    if (format === "card" || format === "both") {
      const card = buildDailyDigestCard(digestData);
      if (targetOpenId) {
        await sendCard(targetOpenId, card);
      } else {
        await sendGroupCard(chatId!, card);
      }
    }

    if (format === "image" || format === "both") {
      const png = renderDailyDigestImage(digestData);
      const imageKey = await uploadImage(png);
      if (targetOpenId) {
        await sendImage(targetOpenId, imageKey);
      } else {
        await sendGroupImage(chatId!, imageKey);
      }
    }

    console.log(`[日报] 日报发送成功${targetOpenId ? "（私信）" : ""}`);
  } catch (err) {
    console.error("[日报] 日报发送失败：", err);
  }
}

export async function getCurrentPendingReviewsForDigest(): Promise<PendingReview[]> {
  const source = getDigestSource();
  const useGithub = source === "github" || source === "both";
  const useGitlab = source === "gitlab" || source === "both";

  const apiPendingReviews = await fetchPendingReviewsFromApi(useGithub, useGitlab);
  const dbPendingReviews = derivePendingReviewsFromDb(useGithub, useGitlab);

  return mergePendingReviews(dbPendingReviews, apiPendingReviews);
}

function mergePendingReviews(
  dbPendingReviews: PendingReview[],
  apiPendingReviews: PendingReview[]
): PendingReview[] {
  const pendingMap = new Map<string, PendingReview>();

  for (const item of dbPendingReviews) {
    pushPendingReview(pendingMap, item);
  }
  for (const item of apiPendingReviews) {
    pushPendingReview(pendingMap, item);
  }

  return [...pendingMap.values()]
    .filter(
      (item) =>
        !isDigestMrIgnored({
          source: item.source,
          repo: item.repo,
          number: item.number,
        })
    )
    .sort((a, b) => b.waitDays - a.waitDays);
}
