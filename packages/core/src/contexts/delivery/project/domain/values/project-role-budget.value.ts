import { ValidationError } from "@open-base/core/lib/errors"

type Props<Role extends string> = Readonly<{
  /** 記録済みの予定は 0 分も未設定と分けて扱う。 */
  source?: "stored"
  budgets: readonly Readonly<{ workType: Role; plannedMinutes: number }>[]
}>

/** 同じ案件の役割別の予定。役割の種類と、集計に含める工数の範囲は呼出側で決める。 */
export class ProjectRoleBudgetValue<Role extends string> {
  private readonly budgets
  readonly totalMinutes

  constructor(props: Props<Role>) {
    const error = ProjectRoleBudgetValue.check(props.budgets, props.source === "stored" ? 0 : 1)

    if (error) {
      throw error
    }

    this.budgets = Object.freeze(
      props.budgets.map((item) =>
        Object.freeze({
          workType: item.workType,
          plannedMinutes: item.plannedMinutes,
        }),
      ),
    )

    this.totalMinutes =
      this.budgets.length === 0
        ? null
        : this.budgets.reduce((sum, item) => sum + item.plannedMinutes, 0)

    Object.freeze(this)
  }

  static validate(budgets: Props<string>["budgets"]) {
    return ProjectRoleBudgetValue.check(budgets, 1)
  }

  private static check(budgets: Props<string>["budgets"], minimum: 0 | 1) {
    if (new Set(budgets.map((item) => item.workType)).size !== budgets.length) {
      return new ValidationError("budget_work_type_duplicated")
    }

    let total = 0

    for (const item of budgets) {
      total += item.plannedMinutes

      if (
        !Number.isSafeInteger(item.plannedMinutes) ||
        item.plannedMinutes < minimum ||
        !Number.isSafeInteger(total)
      ) {
        return new ValidationError("budget_minutes_invalid")
      }
    }

    return null
  }

  /** 予算のある役割だけを元の順に返す。超過分は負のまま示す。 */
  compare(efforts: readonly Readonly<{ workType: string | null; minutes: number }>[]) {
    const totals = new Map<string, number>()

    for (const effort of efforts) {
      if (effort.workType === null) {
        continue
      }

      const next = (totals.get(effort.workType) ?? 0) + effort.minutes

      if (
        !Number.isSafeInteger(effort.minutes) ||
        effort.minutes < 0 ||
        !Number.isSafeInteger(next)
      ) {
        throw new ValidationError("effort_minutes_invalid")
      }

      totals.set(effort.workType, next)
    }

    return this.budgets.map((item) => {
      const actualMinutes = totals.get(item.workType) ?? 0

      return { ...item, actualMinutes, remainingMinutes: item.plannedMinutes - actualMinutes }
    })
  }
}
