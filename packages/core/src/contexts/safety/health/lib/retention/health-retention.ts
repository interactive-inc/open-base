import {
  HealthRetentionRule,
  type RetentionTarget,
} from "@open-base/core/safety/health/lib/retention/health-retention.rule"

type HealthCheckupKind = (typeof HealthRetention.HEALTH_CHECKUP_KINDS)[number]

export class HealthRetention {
  private constructor() {}

  /**
   * 健康診断の種類。雇入れ時、定期、特定業務従事者、有害な業務の特別の項目、歯科医師による、都道府県労働局長の指示による
   * 臨時、事業者の指定しない医師の結果を出した（66条5項ただし書）、深夜業の労働者が自ら受けた（66条の2）。
   */

  static readonly HEALTH_CHECKUP_KINDS = [
    "hiring",
    "periodic",
    "specific_work",
    "special",
    "dental",
    "instructed",
    "submitted",
    "self_initiated",
  ] as const

  /** 結果を証明する書面を出して受けた種類。意見を聴く期限は書面を出した日から数える。 */

  static readonly SUBMITTED_CHECKUP_KINDS: ReadonlyArray<HealthCheckupKind> = [
    "submitted",
    "self_initiated",
  ]

  private static addUtc(day: string, years: number, months: number) {
    const value = new Date(`${day}T00:00:00Z`)

    value.setUTCFullYear(value.getUTCFullYear() + years, value.getUTCMonth() + months)

    return value.toISOString().slice(0, 10)
  }

  /**
   * 記録を保存する最後の日。最後の版を記録した日に、その日に当てる規則の年数を足した同じ月日にする。法令の「五年間保存」
   * より一日長く残す側に倒している。2月29日は3月1日にし、SQLiteの `date(x, '+N years')` と同じ値になる。期間の定めが
   * 無い種類と、当てる規則が無い日は null。
   */

  static healthRetainUntil(type: RetentionTarget, lastRecordedOn: string) {
    const years = HealthRetentionRule.healthRetentionRuleOn(lastRecordedOn)?.years[type] ?? null

    return years === null ? null : HealthRetention.addUtc(lastRecordedOn, years, 0)
  }

  /** 消去してよい日か。保存する最後の日を過ぎた日だけで、期間の定めが無い記録は消去しない。 */

  static isHealthRetentionOver(type: RetentionTarget, lastRecordedOn: string, today: string) {
    const until = HealthRetention.healthRetainUntil(type, lastRecordedOn)

    return until !== null && today > until
  }

  /**
   * 健康診断の結果について医師の意見を聴く日の目安（安衛則51条の2）。健康診断を行った日から3か月、66条5項ただし書の
   * 書面は出した日から3か月、66条の2の自ら受けた結果は出した日から2か月。月末の日は翌月にずれることがあり、示すだけで
   * 遅れを判定しない。書面を出した日が無ければ null。
   */

  static checkupOpinionDueOn(
    checkup: Readonly<{
      kind: HealthCheckupKind
      examined_on: string
      submitted_on: string | null
    }>,
  ) {
    if (!HealthRetention.SUBMITTED_CHECKUP_KINDS.includes(checkup.kind)) {
      return HealthRetention.addUtc(checkup.examined_on, 0, 3)
    }

    if (checkup.submitted_on === null) {
      return null
    }

    return HealthRetention.addUtc(
      checkup.submitted_on,
      0,
      checkup.kind === "self_initiated" ? 2 : 3,
    )
  }
}
