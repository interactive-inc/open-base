import type { PermissionComparison } from "@open-base/core/company/procedure/domain/values/permission-comparison.value"
import type { PermissionExpectation } from "@open-base/core/company/procedure/domain/values/permission-expectation.value"

type Props = Readonly<{
  checks: readonly Readonly<{
    id: string
    revision: number
    rule: PermissionExpectation
    enabled: boolean
    mode: "warn" | "block"
    starts_at: string
    ends_at: string | null
  }>[]
  results: readonly PermissionComparison[]
}>

/** 同じ名簿で比べた変更の影響と、保存した検査を現在も判断に使えるかを判定する。 */
export class PermissionCheckSummaryValue {
  readonly checks
  readonly results

  constructor(props: Props) {
    this.checks = Object.freeze([...props.checks])
    this.results = Object.freeze([...props.results])
    Object.freeze(this)
  }

  /** 警告だけの規則や、変更前からある不一致だけでは止めない。 */
  get blocking(): string[] {
    const protectedChecks = new Map(
      this.checks
        .filter((check) => check.enabled && check.mode === "block")
        .map((check) => [check.id, check.revision]),
    )

    return this.results
      .filter(
        (result) =>
          protectedChecks.get(result.id) === result.revision &&
          result.proposed &&
          result.proposed.mismatched > result.current.mismatched,
      )
      .map((result) => result.id)
  }

  /** 変更を採用する場合に残す実績。提案を履歴に重複して残さない。 */
  applied(): PermissionComparison[] {
    return this.results.map((result) => ({
      id: result.id,
      revision: result.revision,
      current: result.proposed ?? result.current,
      projected_on: result.projected_on,
    }))
  }

  /** 不一致と未確認を規則ごとに数える。同じ規則でも対象者によって両方があり得る。 */
  findings(
    input: Readonly<{
      at: Date
      today: string | null
      ranAt: string | null
      maxAgeMs: number
      bypass: boolean
      recordedBypass: boolean | null
    }>,
  ) {
    const now = input.at.getTime()
    const ran = input.ranAt === null ? NaN : Date.parse(input.ranAt)
    const age = now - ran
    const fresh = Number.isFinite(age) && age >= 0 && age <= input.maxAgeMs
    const results = new Map(this.results.map((result) => [result.id, result]))
    let mismatch = 0
    let unverified = 0

    for (const check of this.checks) {
      const start = Date.parse(check.starts_at)
      const end = check.ends_at === null ? Infinity : Date.parse(check.ends_at)

      if (!check.enabled || now < start || now >= end) {
        continue
      }

      const result = results.get(check.id)

      if (
        !fresh ||
        !(start <= ran && ran < end) ||
        !result ||
        result.revision !== check.revision ||
        result.current.status === "inactive" ||
        (check.rule.kind === "approval_bypass"
          ? input.recordedBypass !== input.bypass
          : input.today === null || result.projected_on !== input.today)
      ) {
        unverified++

        continue
      }

      if (result.current.status === "mismatch") {
        mismatch++
      }

      if (result.current.unverified || result.current.status === "unverified") {
        unverified++
      }
    }

    return { mismatch, unverified }
  }
}
