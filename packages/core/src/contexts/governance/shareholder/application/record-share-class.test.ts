import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"
import { ShareholderInspectionRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-inspection.repository"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { expect, test } from "vitest"
import { RecordShareClass } from "@open-base/core/governance/shareholder/application/record-share-class"
import { RecordShareholder } from "@open-base/core/governance/shareholder/application/record-shareholder"
import { RecordShareholderInspection } from "@open-base/core/governance/shareholder/application/record-shareholder-inspection"
import { ShareClassValue } from "@open-base/core/governance/shareholder/domain/values/share-class.value"
import { ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"
import { ShareholderInspectionValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"
import { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"
import {
  inspectionOf,
  shareClassOf,
  shareholderOf,
  today,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

const shareClass = (fields: ReturnType<typeof shareClassOf>) =>
  new ShareClassEntity({ version: new ShareClassValue(fields) })

/** 版を読む偽物。保存したものを返す。 */
function versioned<E extends { id: string; revision: number }>(
  state: { latest?: E; replay?: E } = {},
) {
  const saved: E[] = []
  return {
    saved,
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    save: async (entity: E) => {
      saved.push(entity)
      return { id: entity.id, revision: entity.revision }
    },
  }
}

test("種類の版は記録済みの異動の最後の有効日を読んで確かめ、再送は保存済みの版を返す", async () => {
  const first = shareClassOf()
  const classes = versioned({ latest: shareClass(first) })
  const next = { ...first, expected_revision: 1, issued_shares: 2000, effective_on: "2021-04-01" }
  const shareholderClassBeforeMovement = await new RecordShareClass(unitContext, {
    classesRepository: repositoryFake(ShareClassRepository, classes),
    movementsRepository: repositoryFake(ShareholderMovementRepository, {
      readLatestEffectiveOn: async () => "2022-01-01",
    }),
  }).execute({ ...next, key: "key" })
  expect(shareholderClassBeforeMovement).toBeInstanceOf(ConflictError)
  expect(shareholderClassBeforeMovement).toMatchObject({
    code: "shareholder_class_before_movement",
  })
  expect(
    await new RecordShareClass(unitContext, {
      classesRepository: repositoryFake(ShareClassRepository, classes),
      movementsRepository: repositoryFake(ShareholderMovementRepository, {
        readLatestEffectiveOn: async () => "2021-04-01",
      }),
    }).execute({ ...next, key: "key" }),
  ).toEqual({ id: first.id, revision: 2 })
  const replayed = versioned({ replay: shareClass(first) })
  const movements = { readLatestEffectiveOn: async () => null }
  expect(
    await new RecordShareClass(unitContext, {
      classesRepository: repositoryFake(ShareClassRepository, replayed),
      movementsRepository: repositoryFake(ShareholderMovementRepository, movements),
    }).execute({
      ...first,
      key: "key",
    }),
  ).toEqual({
    id: first.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordShareClass(unitContext, {
    classesRepository: repositoryFake(ShareClassRepository, replayed),
    movementsRepository: repositoryFake(ShareholderMovementRepository, movements),
  }).execute({
    ...first,
    name: "Other",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
})

test("記載の版と請求の版は前の版を読んで確かめて保存する", async () => {
  const first = shareholderOf()
  const shareholders = versioned({
    latest: new ShareholderEntity({ version: new ShareholderChangeValue(first), recorded: null }),
  })
  const shareholderKindFixed = await new RecordShareholder(unitContext, {
    shareholdersRepository: repositoryFake(ShareholderRepository, shareholders),
  }).execute({
    ...first,
    expected_revision: 1,
    kind: "corporation",
    key: "key",
  })
  expect(shareholderKindFixed).toBeInstanceOf(ConflictError)
  expect(shareholderKindFixed).toMatchObject({ code: "shareholder_kind_fixed" })
  expect(shareholders.saved).toEqual([])
  const received = inspectionOf()
  const inspections = versioned({
    latest: new ShareholderInspectionEntity({ version: new ShareholderInspectionValue(received) }),
  })
  const refused = {
    ...received,
    expected_revision: 1,
    status: "refused" as const,
    responded_on: today,
    refusal_reason: "purpose_other_than_rights" as const,
  }
  const shareholderHumanDecisionRequired = await new RecordShareholderInspection(unitContext, {
    inspectionsRepository: repositoryFake(ShareholderInspectionRepository, inspections),
  }).execute({ ...refused, today, decidedByHuman: false, key: "key" })
  expect(shareholderHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(shareholderHumanDecisionRequired).toMatchObject({
    code: "shareholder_human_decision_required",
  })
  expect(
    await new RecordShareholderInspection(unitContext, {
      inspectionsRepository: repositoryFake(ShareholderInspectionRepository, inspections),
    }).execute({ ...refused, today, decidedByHuman: true, key: "key" }),
  ).toEqual({ id: received.id, revision: 2 })
})
