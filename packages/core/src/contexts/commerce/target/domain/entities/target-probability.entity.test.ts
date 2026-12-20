import { expect, test } from "vitest"
import { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import {
  targetProbabilityCommandSchema,
  type TargetProbabilityCommand,
} from "@open-base/core/commerce/target/domain/target-command"

const define: TargetProbabilityCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  rates: { lead: 10, qualified: 40, negotiating: 70 },
  action: "define",
  reason: "Sales plan",
}

test("確度は期間を変えずに改定の版で足す", () => {
  const first = TargetProbabilityEntity.change(null, define)
  if (typeof first === "string") throw new Error(first)
  const revise = {
    ...define,
    expected_revision: 1,
    action: "revise" as const,
    rates: { lead: 5, qualified: 30, negotiating: 80 },
  }
  expect(TargetProbabilityEntity.change(first.record, revise)).toBeInstanceOf(
    TargetProbabilityEntity,
  )
  expect(TargetProbabilityEntity.change(first.record, { ...revise, ends_on: "2027-12-31" })).toBe(
    "invalid_target_probability_transition",
  )
  expect(TargetProbabilityEntity.change(first.record, { ...revise, action: "define" })).toBe(
    "invalid_target_probability_transition",
  )
  expect(TargetProbabilityEntity.change(null, { ...define, action: "revise" })).toBe(
    "invalid_target_probability_transition",
  )
  expect(TargetProbabilityEntity.change(first.record, { ...revise, expected_revision: 2 })).toBe(
    "target_probability_revision_conflict",
  )
})

test("確度は0から100の整数の百分率に限る", () => {
  for (const lead of [-1, 101, 12.5])
    expect(
      targetProbabilityCommandSchema.safeParse({ ...define, rates: { ...define.rates, lead } })
        .success,
    ).toBe(false)
  expect(
    targetProbabilityCommandSchema.safeParse({ ...define, starts_on: "2027-10-01" }).success,
  ).toBe(false)
})
