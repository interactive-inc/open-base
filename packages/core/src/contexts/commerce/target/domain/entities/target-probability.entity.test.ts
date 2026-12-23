import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { expect, test } from "vitest"
import { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import { TargetProbabilityChangeValue } from "@open-base/core/commerce/target/domain/values/target-probability-change.value"
import { ZodError } from "zod"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const define: TargetProbabilityChangeValue = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  rates: { lead: 10, qualified: 40, negotiating: 70 },
  action: "define",
  reason: "Sales plan",
}

test("確度は期間を変えずに改定の版で足す", () => {
  const first = TargetProbabilityEntity.change(null, new TargetProbabilityChangeValue(define))
  if (first instanceof ApplicationError) {
    throw first
  }
  const revise = {
    ...define,
    expected_revision: 1,
    action: "revise" as const,
    rates: { lead: 5, qualified: 30, negotiating: 80 },
  }
  expect(
    TargetProbabilityEntity.change(
      TargetProbabilityRepository.revisionOf(first),
      new TargetProbabilityChangeValue(revise),
    ),
  ).toBeInstanceOf(TargetProbabilityEntity)
  expectFailure(
    TargetProbabilityEntity.change(
      TargetProbabilityRepository.revisionOf(first),
      new TargetProbabilityChangeValue({
        ...revise,
        ends_on: "2027-12-31",
      }),
    ),
    ConflictError,
    "invalid_target_probability_transition",
  )
  expectFailure(
    TargetProbabilityEntity.change(
      TargetProbabilityRepository.revisionOf(first),
      new TargetProbabilityChangeValue({
        ...revise,
        action: "define",
      }),
    ),
    ConflictError,
    "invalid_target_probability_transition",
  )
  expectFailure(
    TargetProbabilityEntity.change(
      null,
      new TargetProbabilityChangeValue({ ...define, action: "revise" }),
    ),
    ConflictError,
    "invalid_target_probability_transition",
  )
  expectFailure(
    TargetProbabilityEntity.change(
      TargetProbabilityRepository.revisionOf(first),
      new TargetProbabilityChangeValue({
        ...revise,
        expected_revision: 2,
      }),
    ),
    ConflictError,
    "target_probability_revision_conflict",
  )
})

test("確度は0から100の整数の百分率に限る", () => {
  for (const lead of [-1, 101, 12.5]) {
    expect(
      () =>
        new TargetProbabilityChangeValue({
          ...define,
          rates: { ...define.rates, lead },
        }),
    ).toThrow(ZodError)
  }
  expect(
    () =>
      new TargetProbabilityChangeValue({
        ...define,
        starts_on: "2027-10-01",
      }),
  ).toThrow(ZodError)
})
