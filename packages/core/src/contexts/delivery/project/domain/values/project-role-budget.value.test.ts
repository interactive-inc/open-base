import { expect, test } from "vitest"
import { ProjectRoleBudgetValue } from "@open-base/core/delivery/project/domain/values/project-role-budget.value"

const one = { workType: "design", plannedMinutes: 120 }
test("役割の予定と分散した実績を照合し、未設定と実績ゼロ、超過を分ける", () => {
  const plan = new ProjectRoleBudgetValue({
    budgets: [one, { workType: "review", plannedMinutes: 30 }],
  })
  expect(plan.totalMinutes).toBe(150)
  expect(
    plan.compare([
      { workType: "design", minutes: 60 },
      { workType: null, minutes: 50 },
      { workType: "other", minutes: 90 },
      { workType: "design", minutes: 80 },
    ]),
  ).toEqual([
    { ...one, actualMinutes: 140, remainingMinutes: -20 },
    { workType: "review", plannedMinutes: 30, actualMinutes: 0, remainingMinutes: 30 },
  ])
  expect(new ProjectRoleBudgetValue({ budgets: [] }).totalMinutes).toBeNull()
})
test("重複した役割、不正な分と合計の桁あふれを拒む", () => {
  expect(ProjectRoleBudgetValue.validate([one, one])).toMatchObject({
    code: "budget_work_type_duplicated",
  })
  for (const plannedMinutes of [0, -1, 0.5, Number.MAX_SAFE_INTEGER]) {
    expect(
      () => new ProjectRoleBudgetValue({ budgets: [one, { workType: "other", plannedMinutes }] }),
    ).toThrow("budget_minutes_invalid")
  }
  const plan = new ProjectRoleBudgetValue({ budgets: [one] })
  expect(() =>
    plan.compare([
      { workType: "design", minutes: Number.MAX_SAFE_INTEGER },
      { workType: "design", minutes: 1 },
    ]),
  ).toThrow("effort_minutes_invalid")
})

test("保存済みの 0 分は未設定と分けて超過を示し、新しい予定では拒む", () => {
  const budgets = [{ workType: "design", plannedMinutes: 0 }]
  const stored = new ProjectRoleBudgetValue({ budgets, source: "stored" })
  expect(stored.totalMinutes).toBe(0)
  expect(stored.compare([{ workType: "design", minutes: 30 }])).toEqual([
    { workType: "design", plannedMinutes: 0, actualMinutes: 30, remainingMinutes: -30 },
  ])
  expect(ProjectRoleBudgetValue.validate(budgets)).toMatchObject({ code: "budget_minutes_invalid" })
  expect(
    () =>
      new ProjectRoleBudgetValue({ source: "stored", budgets: [{ ...one, plannedMinutes: -1 }] }),
  ).toThrow("budget_minutes_invalid")
})
