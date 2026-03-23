import { eq, and, or, isNull, gt } from "drizzle-orm";
import { getDb } from "./db.js";
import { silenceRules } from "./schema.js";

export type SilenceRuleType = "mute_repo" | "mute_event" | "dnd_time";

export interface SilenceRule {
  id: number;
  feishuOpenId: string;
  ruleType: string;
  ruleValue: string;
  expiresAt: string | null;
  createdAt: string;
}

export function addSilenceRule(params: {
  feishuOpenId: string;
  ruleType: SilenceRuleType;
  ruleValue: Record<string, any>;
  expiresAt?: string;
}): SilenceRule {
  const db = getDb();
  return db
    .insert(silenceRules)
    .values({
      feishuOpenId: params.feishuOpenId,
      ruleType: params.ruleType,
      ruleValue: JSON.stringify(params.ruleValue),
      expiresAt: params.expiresAt ?? null,
    })
    .returning()
    .get() as SilenceRule;
}

export function removeSilenceRule(
  feishuOpenId: string,
  ruleType: SilenceRuleType,
  ruleValue: Record<string, any>
): number {
  const db = getDb();
  const rules = getActiveRules(feishuOpenId);
  let deleted = 0;
  for (const rule of rules) {
    if (rule.ruleType !== ruleType) continue;
    const parsed = JSON.parse(rule.ruleValue);
    // Match by the primary key of the rule value
    const matches =
      (ruleType === "mute_repo" && parsed.repo === ruleValue.repo) ||
      (ruleType === "mute_event" && parsed.event_type === ruleValue.event_type) ||
      (ruleType === "dnd_time" && parsed.start === ruleValue.start && parsed.end === ruleValue.end);
    if (matches) {
      db.delete(silenceRules).where(eq(silenceRules.id, rule.id)).run();
      deleted++;
    }
  }
  return deleted;
}

export function getActiveRules(feishuOpenId: string): SilenceRule[] {
  const db = getDb();
  const now = new Date().toISOString();
  return db
    .select()
    .from(silenceRules)
    .where(
      and(
        eq(silenceRules.feishuOpenId, feishuOpenId),
        or(isNull(silenceRules.expiresAt), gt(silenceRules.expiresAt, now))
      )
    )
    .all() as SilenceRule[];
}

export function clearAllRules(feishuOpenId: string): number {
  const db = getDb();
  const result = db
    .delete(silenceRules)
    .where(eq(silenceRules.feishuOpenId, feishuOpenId))
    .run();
  return result.changes;
}
