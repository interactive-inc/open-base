import type { PermissionExpectation } from "@open-base/core/company/procedure/domain/values/permission-expectation.value"
import type { PermissionCheckResult } from "@open-base/core/company/procedure/domain/values/permission-check-result.value"
import type { PermissionComparison } from "@open-base/core/company/procedure/domain/values/permission-comparison.value"

type Check = Readonly<{
  id: string
  revision: number
  rule: PermissionExpectation
  enabled: boolean
  starts_at: string
  ends_at: string | null
}>
type Target = Readonly<{
  unitId: string
  employeeId: string
  accountId: string | null
  position?: string | null
}>
type Role = Readonly<{ roleId: string }>
type Mandate = Readonly<{ managerId: string; position: string; roleId: string }>
type Props<R, M> = Readonly<{
  at: Date
  today: string | null
  projectedOn: string | null
  bypass: boolean
  units: ReadonlySet<string>
  privateUnits?: ReadonlySet<string>
  known?: ReadonlySet<string>
  roles: ReadonlyMap<string, R>
  mandates: ReadonlyMap<string, readonly M[]>
  targets: ReadonlyMap<string, readonly Target[]>
  hasPermission: (accountId: string, permission: string) => boolean | null
  allows: (mandate: M, role: R, accountId: string) => boolean
  current: (role: R) => boolean
  proposed?: ((role: R) => boolean) | undefined
}>

/** 同じ時点の名簿・任命を一度だけ照合し、即時付与を認める範囲の変更前後を比べる。 */
export class CompanyPermissionCheckService<R extends Role, M extends Mandate> {
  constructor(private readonly props: Props<R, M>) {
    Object.freeze(this)
  }

  evaluate(check: Check): PermissionComparison {
    const result = (current: PermissionCheckResult, proposed = current): PermissionComparison => ({
      id: check.id,
      revision: check.revision,
      current,
      ...(this.props.proposed && { proposed }),
      projected_on: this.props.projectedOn,
    })

    const unavailable = (reason: string, inactive = false) =>
      result({
        status: inactive ? "inactive" : "unverified",
        reason,
        checked: 0,
        mismatched: 0,
        unverified: inactive ? 0 : 1,
        actual: null,
      })

    if (!check.enabled) {
      return unavailable("disabled", true)
    }

    const at = this.props.at.getTime()
    const start = Date.parse(check.starts_at)
    const end = check.ends_at === null ? Infinity : Date.parse(check.ends_at)

    if (!Number.isFinite(at) || !(start < end)) {
      return unavailable("invalid_period")
    }

    if (at < start) {
      return unavailable("not_started", true)
    }

    if (at >= end) {
      return unavailable("expired", true)
    }

    const rule = check.rule

    if (rule.kind === "approval_bypass") {
      return result(this.compare(this.props.bypass, this.props.bypass === rule.expected, rule.kind))
    }

    if (!this.props.today || this.props.projectedOn !== this.props.today) {
      return unavailable("projection_not_current")
    }

    if (!this.props.units.has(rule.unit_id)) {
      return unavailable("unit_unavailable")
    }

    if (rule.kind === "unit_private") {
      if (!this.props.privateUnits) {
        return unavailable("unit_unavailable")
      }

      const actual = this.props.privateUnits.has(rule.unit_id)

      return result(this.compare(actual, actual === rule.expected, rule.kind))
    }

    if (rule.kind === "unit_permission") {
      if (!this.props.known?.has(rule.permission)) {
        return unavailable("unknown_permission")
      }

      const targets = this.targets(rule.unit_id, rule.include_descendants, rule.position)

      if (!targets.size) {
        return unavailable("no_target")
      }

      let unverified = 0
      let mismatched = 0
      let actual = 0

      for (const accountId of targets.values()) {
        const has: boolean | null = accountId
          ? this.props.hasPermission(accountId, rule.permission)
          : null

        if (has === null) {
          unverified++

          continue
        }

        if (has) {
          actual++
        }

        if (has !== rule.expected) {
          mismatched++
        }
      }

      return result(
        this.counts(targets.size - unverified, mismatched, unverified, actual, rule.kind),
      )
    }

    const role = this.props.roles.get(rule.role_id)

    if (!role) {
      return unavailable("role_unavailable")
    }

    const mandates = (this.props.mandates.get(rule.unit_id) ?? []).filter(
      (m) => m.position === rule.position && m.roleId === role.roleId,
    )

    if (rule.kind === "manager_count") {
      if (!Number.isSafeInteger(rule.minimum) || rule.minimum < 1) {
        return unavailable("invalid_minimum")
      }

      const count = new Set(mandates.map((m) => m.managerId)).size

      return result(this.compare(count, count >= rule.minimum, rule.kind))
    }

    if (!this.props.units.has(rule.target_unit_id)) {
      return unavailable("target_unit_unavailable")
    }

    if (!mandates.length) {
      return unavailable("no_mandate")
    }

    const targets = this.targets(rule.target_unit_id, rule.include_descendants)
    let checked = 0
    let allowed = 0
    let unverified = 0

    for (const mandate of mandates) {
      for (const accountId of targets.values()) {
        if (accountId === mandate.managerId) {
          continue
        }

        if (!accountId) {
          unverified++

          continue
        }

        checked++

        if (this.props.allows(mandate, role, accountId)) {
          allowed++
        }
      }
    }

    if (!checked && !unverified) {
      return unavailable("no_target")
    }

    // 省略設定を根拠に新しい付与を許可しない。提案で変わるのは即時付与の対象だけ。
    const split = (admit: (candidate: R) => boolean) => {
      const immediate = admit(role) ? allowed : 0

      const actual = {
        forbidden: checked - allowed,
        approval_required: allowed - immediate,
        immediate,
      }

      return this.counts(checked, checked - actual[rule.expected], unverified, actual, rule.kind)
    }

    return result(split(this.props.current), this.props.proposed && split(this.props.proposed))
  }

  private targets(unitId: string, descendants: boolean, position?: string) {
    const accounts = new Map<string, string | null>()

    for (const row of this.props.targets.get(unitId) ?? []) {
      if ((descendants || row.unitId === unitId) && (!position || row.position === position)) {
        accounts.set(row.employeeId, row.accountId)
      }
    }

    return accounts
  }

  private compare(
    actual: number | boolean,
    agrees: boolean,
    reason: string,
  ): PermissionCheckResult {
    return this.counts(1, agrees ? 0 : 1, 0, actual, reason)
  }

  private counts(
    checked: number,
    mismatched: number,
    unverified: number,
    actual: PermissionCheckResult["actual"],
    reason: string,
  ): PermissionCheckResult {
    return {
      status: mismatched ? "mismatch" : unverified ? "unverified" : "matched",
      reason: mismatched ? reason : unverified ? "account_unavailable" : "matched",
      checked,
      mismatched,
      unverified,
      actual,
    }
  }
}
