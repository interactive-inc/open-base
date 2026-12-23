import { ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import { CheckDepartmentTreeService } from "@open-base/core/external/organization/domain/services/check-department-tree.service"
import {
  departmentOf,
  organizationId,
  otherOrganizationId,
  periodOf,
} from "@open-base/core/external/organization/test/organization.test-support"

const checkDepartmentTreeService = new CheckDepartmentTreeService()

const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const c = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const check = (...departments: Parameters<CheckDepartmentTreeService["checkDepartmentTree"]>[1]) =>
  checkDepartmentTreeService.checkDepartmentTree(organizationId, departments)

describe("部署の木", () => {
  test("一つの組織に置ける部署は500まで", () => {
    const departments = Array.from({ length: 501 }, () =>
      departmentOf(crypto.randomUUID(), [periodOf("2027-04-01", null)]),
    )

    expect(check(...departments.slice(1))).toBeNull()
    expect(check(...departments)).toMatchObject({ code: "organization_department_limit" })
  })

  test("深さに上限を置かず、親の期間に覆われた子を受け付ける", () => {
    const ids = Array.from(
      { length: 50 },
      (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    )
    const chain = ids.map((id, index) =>
      departmentOf(id, [
        periodOf("2027-04-01", null, { parent_id: index ? ids[index - 1]! : null }),
      ]),
    )
    expect(check(...chain)).toBeNull()
  })

  test("別の組織の部署と知らない部署を親にしない", () => {
    const foreign = departmentOf(a, [periodOf("2027-04-01", null)], {
      organization_id: otherOrganizationId,
    })
    const child = departmentOf(b, [periodOf("2027-04-01", null, { parent_id: a })])
    const departmentParentOutsideOrganization = check(foreign, child)
    expect(departmentParentOutsideOrganization).toBeInstanceOf(ConflictError)
    expect(departmentParentOutsideOrganization).toMatchObject({
      code: "department_parent_outside_organization",
    })
    const departmentParentOutsideOrganization2 = check(child)
    expect(departmentParentOutsideOrganization2).toBeInstanceOf(ConflictError)
    expect(departmentParentOutsideOrganization2).toMatchObject({
      code: "department_parent_outside_organization",
    })
  })

  test("子の期間が親の期間からはみ出せば拒否し、続く親の期間で覆えば受け付ける", () => {
    const parent = departmentOf(a, [periodOf("2027-04-01", "2028-04-01")], {
      ending: { type: "closed" },
    })
    const child = departmentOf(b, [periodOf("2027-04-01", null, { parent_id: a })])
    const departmentParentPeriodUncovered = check(parent, child)
    expect(departmentParentPeriodUncovered).toBeInstanceOf(ConflictError)
    expect(departmentParentPeriodUncovered).toMatchObject({
      code: "department_parent_period_uncovered",
    })
    const renamed = departmentOf(a, [
      periodOf("2027-04-01", "2028-04-01"),
      periodOf("2028-04-01", null, { name: "Renamed" }),
    ])
    expect(check(renamed, child)).toBeNull()
    const early = departmentOf(b, [periodOf("2027-03-01", null, { parent_id: a })])
    const departmentParentPeriodUncovered2 = check(renamed, early)
    expect(departmentParentPeriodUncovered2).toBeInstanceOf(ConflictError)
    expect(departmentParentPeriodUncovered2).toMatchObject({
      code: "department_parent_period_uncovered",
    })
  })

  test("どの日にも親をたどって同じ部署に戻らない", () => {
    // 2028年度から a を b の下へ移すと、b はまだ a の下にあるので循環する。
    const first = departmentOf(a, [
      periodOf("2027-04-01", "2028-04-01"),
      periodOf("2028-04-01", null, { parent_id: b }),
    ])
    const second = departmentOf(b, [periodOf("2027-04-01", null, { parent_id: a })])
    const departmentCycle = check(first, second)
    expect(departmentCycle).toBeInstanceOf(ConflictError)
    expect(departmentCycle).toMatchObject({ code: "department_cycle" })
    // b を同じ日に組織の直下へ移せば循環しない。
    const moved = departmentOf(b, [
      periodOf("2027-04-01", "2028-04-01", { parent_id: a }),
      periodOf("2028-04-01", null),
    ])
    expect(check(first, moved)).toBeNull()
  })

  test("統合先は同じ組織で、統合した日に存在する部署に限る", () => {
    const merged = departmentOf(a, [periodOf("2027-04-01", "2028-04-01")], {
      ending: { type: "merged", into_id: b },
    })
    expect(check(merged, departmentOf(b, [periodOf("2027-04-01", null)]))).toBeNull()
    const departmentMergeTargetInvalid = check(
      merged,
      departmentOf(b, [periodOf("2028-05-01", null)]),
    )
    expect(departmentMergeTargetInvalid).toBeInstanceOf(ConflictError)
    expect(departmentMergeTargetInvalid).toMatchObject({ code: "department_merge_target_invalid" })
    const departmentMergeTargetInvalid2 = check(merged)
    expect(departmentMergeTargetInvalid2).toBeInstanceOf(ConflictError)
    expect(departmentMergeTargetInvalid2).toMatchObject({ code: "department_merge_target_invalid" })
  })

  test("ある日の組織図はその日の名称と親で部署を返す", () => {
    const parent = departmentOf(a, [
      periodOf("2027-04-01", "2028-04-01", { name: "Sales" }),
      periodOf("2028-04-01", null, { name: "Sales and Marketing" }),
    ])
    const child = departmentOf(b, [periodOf("2027-10-01", null, { parent_id: a, name: "Retail" })])
    const closed = departmentOf(c, [periodOf("2027-04-01", "2027-10-01")], {
      ending: { type: "closed" },
    })
    expect(
      checkDepartmentTreeService.departmentChartOn([parent, child, closed], "2027-09-30"),
    ).toEqual([
      { id: a, name: "Sales", parent_id: null, starts_on: "2027-04-01", ends_on: "2028-04-01" },
      { id: c, name: "Sales", parent_id: null, starts_on: "2027-04-01", ends_on: "2027-10-01" },
    ])
    expect(
      checkDepartmentTreeService
        .departmentChartOn([parent, child, closed], "2028-04-01")
        .map((item) => item.name),
    ).toEqual(["Sales and Marketing", "Retail"])
  })
})
