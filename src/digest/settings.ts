import { getSetting, setSetting } from "../store/settings.js";
import type { GitSource } from "../types.js";

const DIGEST_IGNORED_MRS_KEY = "digest_ignored_mrs";
const DIGEST_PAUSE_KEY = "digest_pause";
const DIGEST_IGNORE_CANDIDATES_KEY_PREFIX = "digest_ignore_candidates:";

export interface DigestIgnoredMr {
  source: GitSource;
  repo: string;
  number: number;
  title?: string;
  url?: string;
  createdAt: string;
  createdBy: string;
  expiresAt?: string | null;
}

export interface DigestPause {
  startAt: string;
  endAt: string;
  createdAt: string;
  createdBy: string;
}

export interface DigestIgnoreCandidate {
  source: GitSource;
  repo: string;
  number: number;
  title: string;
  url: string;
  waitDays: number;
}

export function parseDurationMs(input: string): number | null {
  const match = input.trim().match(/^(\d+)\s*([smhdw])$/i);
  if (!match) return null;

  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;

  const unit = match[2].toLowerCase();
  const unitMs: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
    w: 7 * 24 * 60 * 60 * 1000,
  };

  return value * unitMs[unit];
}

export function parseDigestMrRef(input: string): Pick<DigestIgnoredMr, "source" | "repo" | "number" | "url"> | null {
  const value = input.trim();

  const gitHubUrl = value.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)(?:\/.*)?$/i);
  if (gitHubUrl) {
    return {
      source: "github",
      repo: gitHubUrl[1],
      number: Number(gitHubUrl[2]),
      url: value,
    };
  }

  const gitLabUrl = value.match(/^https?:\/\/[^/]+\/(.+?)\/-\/merge_requests\/(\d+)(?:\/.*)?$/i);
  if (gitLabUrl) {
    return {
      source: "gitlab",
      repo: gitLabUrl[1],
      number: Number(gitLabUrl[2]),
      url: value,
    };
  }

  const plainRef = value.match(/^(github|gitlab):([^#\s]+)#(\d+)$/i);
  if (plainRef) {
    return {
      source: plainRef[1].toLowerCase() as GitSource,
      repo: plainRef[2],
      number: Number(plainRef[3]),
    };
  }

  return null;
}

function readJson<T>(key: string, fallback: T): T {
  const raw = getSetting(key);
  if (!raw) return fallback;

  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  setSetting(key, JSON.stringify(value));
}

export function getDigestIgnoredMrs(): DigestIgnoredMr[] {
  const now = new Date().toISOString();
  const rules = readJson<DigestIgnoredMr[]>(DIGEST_IGNORED_MRS_KEY, []);
  const active = rules.filter((rule) => !rule.expiresAt || rule.expiresAt > now);

  if (active.length !== rules.length) {
    writeJson(DIGEST_IGNORED_MRS_KEY, active);
  }

  return active;
}

export function addDigestIgnoredMr(
  rule: Pick<DigestIgnoredMr, "source" | "repo" | "number" | "url" | "title"> & {
    createdBy: string;
    expiresAt?: string | null;
  }
): void {
  const rules = getDigestIgnoredMrs().filter(
    (item) =>
      !(item.source === rule.source && item.repo === rule.repo && item.number === rule.number)
  );

  rules.push({
    source: rule.source,
    repo: rule.repo,
    number: rule.number,
    title: rule.title,
    url: rule.url,
    createdAt: new Date().toISOString(),
    createdBy: rule.createdBy,
    expiresAt: rule.expiresAt ?? null,
  });

  writeJson(DIGEST_IGNORED_MRS_KEY, rules);
}

export function removeDigestIgnoredMr(
  ref: Pick<DigestIgnoredMr, "source" | "repo" | "number">
): boolean {
  const rules = getDigestIgnoredMrs();
  const filtered = rules.filter(
    (item) =>
      !(item.source === ref.source && item.repo === ref.repo && item.number === ref.number)
  );

  if (filtered.length === rules.length) {
    return false;
  }

  writeJson(DIGEST_IGNORED_MRS_KEY, filtered);
  return true;
}

export function isDigestMrIgnored(ref: Pick<DigestIgnoredMr, "source" | "repo" | "number">): boolean {
  return getDigestIgnoredMrs().some(
    (item) =>
      item.source === ref.source && item.repo === ref.repo && item.number === ref.number
  );
}

export function getDigestPause(): DigestPause | null {
  const pause = readJson<DigestPause | null>(DIGEST_PAUSE_KEY, null);
  if (!pause) return null;

  if (new Date(pause.endAt).getTime() <= Date.now()) {
    clearDigestPause();
    return null;
  }

  return pause;
}

export function setDigestPause(durationMs: number, createdBy: string): DigestPause {
  const now = new Date();
  const pause: DigestPause = {
    startAt: now.toISOString(),
    endAt: new Date(now.getTime() + durationMs).toISOString(),
    createdAt: now.toISOString(),
    createdBy,
  };
  writeJson(DIGEST_PAUSE_KEY, pause);
  return pause;
}

export function clearDigestPause(): void {
  writeJson(DIGEST_PAUSE_KEY, null);
}

export function isDigestPausedNow(): boolean {
  return getDigestPause() !== null;
}

export function saveDigestIgnoreCandidates(
  openId: string,
  candidates: DigestIgnoreCandidate[]
): void {
  writeJson(`${DIGEST_IGNORE_CANDIDATES_KEY_PREFIX}${openId}`, candidates);
}

export function getDigestIgnoreCandidates(openId: string): DigestIgnoreCandidate[] {
  return readJson<DigestIgnoreCandidate[]>(
    `${DIGEST_IGNORE_CANDIDATES_KEY_PREFIX}${openId}`,
    []
  );
}
