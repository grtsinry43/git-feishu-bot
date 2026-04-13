import { config } from "../config.js";
import { queryEvents } from "../store/events.js";
import { getSetting } from "../store/settings.js";
import { sendCard, sendGroupCard } from "../notify/client.js";
import { buildWeeklyDigestCard } from "../notify/cards/weekly-digest.js";
import { getCurrentPendingReviewsForDigest } from "./daily.js";
import type { WeeklyDigestData } from "./types.js";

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

function getLastWeekRange(timeZone: string) {
  const now = new Date();
  const todayStart = getZonedMidnightUtc(now, timeZone);
  const weekdayLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(todayStart);
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const normalizedWeekday = weekdayMap[weekdayLabel] ?? 1;
  const thisWeekStart = new Date(
    todayStart.getTime() - (normalizedWeekday - 1) * 24 * 60 * 60 * 1000
  );
  const lastWeekStart = new Date(thisWeekStart.getTime() - 7 * 24 * 60 * 60 * 1000);
  const lastWeekEnd = thisWeekStart;

  const formatter = new Intl.DateTimeFormat("zh-CN", {
    timeZone,
    month: "2-digit",
    day: "2-digit",
  });
  const dateRange = `${formatter.format(lastWeekStart)} - ${formatter.format(
    new Date(lastWeekEnd.getTime() - 24 * 60 * 60 * 1000)
  )}`;

  return { lastWeekStart, lastWeekEnd, dateRange };
}

export async function sendWeeklyDigest(targetOpenId?: string): Promise<void> {
  const chatId = getSetting("digest_chat_id");
  if (!targetOpenId && !chatId) {
    console.log("[周报] 未设置日报群，请先在群里执行 /admin setgroup");
    return;
  }

  const { lastWeekStart, lastWeekEnd, dateRange } = getLastWeekRange(config.timezone);
  const events = queryEvents({ limit: 5000 }).filter((event) => {
    const ts = new Date(event.timestamp).getTime();
    return Number.isFinite(ts) && ts >= lastWeekStart.getTime() && ts < lastWeekEnd.getTime();
  });

  const mergedMRs = events
    .filter((event) => event.eventType === "mr_merged")
    .map((event) => {
      const payload = JSON.parse(event.payload) as { number?: number; title?: string; url?: string };
      return {
        repo: event.repoName ?? "",
        number: payload.number,
        title: payload.title ?? "",
        url: payload.url ?? "",
        actor: event.actorUsername ?? "unknown",
      };
    });

  const contributorMap = new Map<string, number>();
  const repoMap = new Map<string, number>();
  for (const event of events) {
    if (event.actorUsername) {
      contributorMap.set(event.actorUsername, (contributorMap.get(event.actorUsername) ?? 0) + 1);
    }
    if (event.repoName) {
      repoMap.set(event.repoName, (repoMap.get(event.repoName) ?? 0) + 1);
    }
  }

  const topContributors = [...contributorMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([actor, count]) => ({ actor, count }));

  const activeRepos = [...repoMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([repo, count]) => ({ repo, count }));

  const stalePendingReviews = (await getCurrentPendingReviewsForDigest())
    .filter((item) => item.waitDays > 3)
    .slice(0, 10)
    .map((item) => ({
      repo: item.repo,
      number: item.number!,
      title: item.title,
      url: item.url,
      waitDays: item.waitDays,
    }));

  const data: WeeklyDigestData = {
    dateRange,
    mergedMRs,
    stalePendingReviews,
    topContributors,
    activeRepos,
    stats: {
      pushes: events.filter((event) => event.eventType === "push").length,
      merges: mergedMRs.length,
      reviewRequests: events.filter((event) => event.eventType === "review_requested").length,
      approvals: events.filter((event) => event.eventType === "mr_approved").length,
      comments: events.filter((event) => event.eventType === "mr_commented" || event.eventType === "mention").length,
      issues: events.filter((event) => event.eventType === "issue_opened" || event.eventType === "issue_assigned" || event.eventType === "issue_closed").length,
      pipelineFailures: events.filter((event) => event.eventType === "pipeline_failed").length,
    },
  };

  const card = buildWeeklyDigestCard(data);
  if (targetOpenId) {
    await sendCard(targetOpenId, card);
  } else {
    await sendGroupCard(chatId!, card);
  }
}
