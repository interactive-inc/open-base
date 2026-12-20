import type {
  HealthCheckup,
  HealthRecordType,
} from "@open-base/core/safety/health/domain/health-command"
import { SUBMITTED_CHECKUP_KINDS } from "@open-base/core/safety/health/domain/health-command"
import { healthRetentionRuleOn } from "@open-base/core/safety/health/domain/catalogs/health-retention-rule.catalog"

function addUtc(day: string, years: number, months: number) {
  const value = new Date(`${day}T00:00:00Z`)
  value.setUTCFullYear(value.getUTCFullYear() + years, value.getUTCMonth() + months)
  return value.toISOString().slice(0, 10)
}

/**
 * 記録を保存する最後の日。最後の版を記録した日に、その日に当てる規則の年数を足した同じ月日にする。法令の「五年間保存」
 * より一日長く残す側に倒している。2月29日は3月1日にし、SQLiteの `date(x, '+N years')` と同じ値になる。期間の定めが
 * 無い種類と、当てる規則が無い日は null。
 */
export function healthRetainUntil(type: HealthRecordType, lastRecordedOn: string) {
  const years = healthRetentionRuleOn(lastRecordedOn)?.years[type] ?? null
  return years === null ? null : addUtc(lastRecordedOn, years, 0)
}

/** 消去してよい日か。保存する最後の日を過ぎた日だけで、期間の定めが無い記録は消去しない。 */
export function isHealthRetentionOver(
  type: HealthRecordType,
  lastRecordedOn: string,
  today: string,
) {
  const until = healthRetainUntil(type, lastRecordedOn)
  return until !== null && today > until
}

/**
 * 健康診断の結果について医師の意見を聴く日の目安（安衛則51条の2）。健康診断を行った日から3か月、66条5項ただし書の
 * 書面は出した日から3か月、66条の2の自ら受けた結果は出した日から2か月。月末の日は翌月にずれることがあり、示すだけで
 * 遅れを判定しない。書面を出した日が無ければ null。
 */
export function checkupOpinionDueOn(
  checkup: Pick<HealthCheckup, "kind" | "examined_on" | "submitted_on">,
) {
  if (!SUBMITTED_CHECKUP_KINDS.includes(checkup.kind)) return addUtc(checkup.examined_on, 0, 3)
  if (checkup.submitted_on === null) return null
  return addUtc(checkup.submitted_on, 0, checkup.kind === "self_initiated" ? 2 : 3)
}
