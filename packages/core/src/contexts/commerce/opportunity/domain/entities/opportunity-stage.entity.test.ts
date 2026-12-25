import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { OpportunityStageEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity-stage.entity"
import { OpportunityStageChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-stage-change.value"
import { expect, test } from "vitest"

const change = (extra: Partial<ConstructorParameters<typeof OpportunityStageChangeValue>[0]>) =>
  new OpportunityStageChangeValue({
    id: "00000000-0000-4000-8000-00000000000a",
    expected_revision: 0,
    name: "First meeting",
    outcome: "open",
    probability: 10,
    position: 1,
    status: "active",
    ...extra,
  })

test("名前、確度、並び順、使うかどうかは直せ、終わりの種類は変えない", () => {
  const stage = OpportunityStageEntity.open(change({}))
  if (stage instanceof ApplicationError) {
    throw stage
  }
  expect(
    stage.change(
      change({
        expected_revision: 1,
        name: "Discovery",
        probability: 20,
        position: 0,
        status: "inactive",
      }),
    ),
  ).toMatchObject({ revision: 2, version: { name: "Discovery", probability: 20, position: 0 } })
  expect(
    stage.change(change({ expected_revision: 1, outcome: "lost", probability: 0 })),
  ).toMatchObject({ constructor: ConflictError, code: "opportunity_stage_outcome_fixed" })
  for (const refused of [
    OpportunityStageEntity.open(change({ expected_revision: 1 })),
    stage.change(change({})),
  ]) {
    expect(refused).toMatchObject({
      constructor: ConflictError,
      code: "opportunity_stage_revision_conflict",
    })
  }
})

test("受注の段階の確度は100、失注の段階の確度は0に限る", () => {
  expect(change({ outcome: "won", probability: 100 }).probability).toBe(100)
  expect(change({ outcome: "lost", probability: 0 }).probability).toBe(0)
  for (const extra of [
    { outcome: "won" as const, probability: 99 },
    { outcome: "lost" as const, probability: 1 },
    { probability: 101 },
    { probability: 0.5 },
  ]) {
    expect(() => change(extra)).toThrow()
  }
})
