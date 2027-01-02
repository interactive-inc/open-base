import { ConflictError } from "@open-base/core/lib/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { parentMapHasCycle } from "@open-base/core/lib/utils"

type DepartmentPeriod = Readonly<{
  starts_on: string
  ends_on: string | null
  name: string
  parent_id: string | null
}>

type Department = Readonly<{
  id: string
  organization_id: string
  periods: readonly DepartmentPeriod[]
  ending: { type: "closed" } | { type: "merged"; into_id: string } | null
}>

export class CheckDepartmentTreeService {
  /** 一つの組織に置ける部署の上限。木の検査は組織の全部署を一度に見る。 */
  private static readonly MAX_DEPARTMENTS = 500

  private static readonly halfOpen = (period: DepartmentPeriod): HalfOpenPeriod =>
    new HalfOpenPeriod({ startsOn: period.starts_on, endsOn: period.ends_on })

  /** ある日の部署の期間。その日に部署が無ければ無い。 */
  departmentPeriodOn(department: Pick<Department, "periods">, date: string) {
    return (
      department.periods.find((period) =>
        CheckDepartmentTreeService.halfOpen(period).containsDate(date),
      ) ?? null
    )
  }

  /**
   * 一つの組織の部署をすべて受け取り、木として成り立つか確かめる。親の部署と統合先は同じ組織の部署に限り、子の期間は
   * 親の期間で隙間なく覆う。統合先は統合した日に存在する部署にする。どの日にも親をたどって同じ部署に戻らない。
   * 親の対応は期間の始まりでだけ変わるので、すべての期間の開始日で循環を確かめれば足りる。
   */
  checkDepartmentTree(
    organizationId: string,
    departments: readonly Department[],
  ): ConflictError | null {
    if (departments.length > CheckDepartmentTreeService.MAX_DEPARTMENTS) {
      return new ConflictError("organization_department_limit")
    }

    const byId = new Map(departments.map((department) => [department.id, department]))

    for (const department of departments) {
      if (department.organization_id !== organizationId) {
        return new ConflictError("department_parent_outside_organization")
      }

      for (const period of department.periods) {
        if (period.parent_id === null) {
          continue
        }

        const parent = byId.get(period.parent_id)

        if (!parent) {
          return new ConflictError("department_parent_outside_organization")
        }

        if (
          !CheckDepartmentTreeService.halfOpen(period).isCoveredBy(
            parent.periods.map(CheckDepartmentTreeService.halfOpen),
          )
        ) {
          return new ConflictError("department_parent_period_uncovered")
        }
      }

      if (department.ending?.type === "merged") {
        const target = byId.get(department.ending.into_id)
        const endedOn = department.periods.at(-1)?.ends_on ?? null

        if (!target || target.id === department.id || endedOn === null) {
          return new ConflictError("department_merge_target_invalid")
        }

        if (this.departmentPeriodOn(target, endedOn) === null) {
          return new ConflictError("department_merge_target_invalid")
        }
      }
    }

    const dates = new Set(
      departments.flatMap((department) => department.periods.map((p) => p.starts_on)),
    )

    for (const date of dates) {
      const parents = new Map<string, string>()

      for (const department of departments) {
        const parent = this.departmentPeriodOn(department, date)?.parent_id

        if (parent) {
          parents.set(department.id, parent)
        }
      }

      if (parentMapHasCycle(parents)) {
        return new ConflictError("department_cycle")
      }
    }

    return null
  }

  /** ある日の組織図。その日に存在する部署を、その日の名称と親の部署で返す。 */
  departmentChartOn(departments: readonly Department[], date: string) {
    return departments.flatMap((department) => {
      const period = this.departmentPeriodOn(department, date)

      return period
        ? [
            {
              id: department.id,
              name: period.name,
              parent_id: period.parent_id,
              starts_on: period.starts_on,
              ends_on: period.ends_on,
            },
          ]
        : []
    })
  }
}
