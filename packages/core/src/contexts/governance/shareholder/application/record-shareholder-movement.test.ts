import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"
import { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { type ShareholderMovementCommand } from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"
import { expect, test } from "vitest"
import { RecordShareholderMovement } from "@open-base/core/governance/shareholder/application/record-shareholder-movement"
import type { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import {
  lineOf,
  movementOf,
  registerOf,
  shareClassOf,
  shareholderOf,
  today,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

function fake(
  register: ReturnType<typeof registerOf>,
  state: {
    replay?: { snapshot: ShareholderMovementCommand; revision: number }
    existing?: ShareholderMovementCommand
  } = {},
) {
  const saved: ShareholderMovementEntity[] = []
  const context = {
    movementsRepository: repositoryFake(ShareholderMovementRepository, {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      readAll: async () => register.movements,
      save: async (movement: ShareholderMovementEntity) => {
        saved.push(movement)
        return { id: movement.id, revision: 1 }
      },
    }),
    classesRepository: repositoryFake(ShareClassRepository, {
      readAll: async () => register.classes,
    }),
    shareholdersRepository: repositoryFake(ShareholderRepository, {
      readAll: async () => register.shareholders,
    }),
  }
  return { context, saved }
}

const execution = { today, decidedByHuman: true, certificatesIssued: false }

test("読んだ異動の数を付けて記録する", async () => {
  const common = shareClassOf()
  const alice = shareholderOf()
  const issuance = movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 1000)])
  const { context, saved } = fake(registerOf({ classes: [[common]], shareholders: [[alice]] }))
  expect(
    await new RecordShareholderMovement(unitContext, context).execute({
      ...execution,
      ...issuance,
      key: "key",
    }),
  ).toEqual({
    id: issuance.id,
    revision: 1,
  })
  expect(saved.map((movement) => movement.recordedCount)).toEqual([0])
})

test("同じ冪等キーの再送は記録済みの異動を返し、内容が違えば拒否し、同じ識別子の異動は足さない", async () => {
  const common = shareClassOf()
  const alice = shareholderOf()
  const issuance = movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 1000)])
  const register = registerOf({ classes: [[common]], shareholders: [[alice]] })
  const replayed = fake(register, { replay: { snapshot: issuance, revision: 1 } })
  expect(
    await new RecordShareholderMovement(unitContext, {
      ...replayed.context,
    }).execute({
      ...execution,
      ...issuance,
      key: "key",
    }),
  ).toEqual({
    id: issuance.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordShareholderMovement(unitContext, {
    ...replayed.context,
  }).execute({
    ...execution,
    ...issuance,
    note: "Other",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  const existing = fake(register, { existing: issuance })
  const shareholderMovementExists = await new RecordShareholderMovement(unitContext, {
    ...existing.context,
  }).execute({
    ...execution,
    ...issuance,
    key: "other",
  })
  expect(shareholderMovementExists).toBeInstanceOf(ConflictError)
  expect(shareholderMovementExists).toMatchObject({ code: "shareholder_movement_exists" })
  expect([...replayed.saved, ...existing.saved]).toEqual([])
})

test("負の持株と種類の合計の不一致は保存しない", async () => {
  const common = shareClassOf()
  const alice = shareholderOf()
  const { context, saved } = fake(registerOf({ classes: [[common]], shareholders: [[alice]] }))
  const shareholderClassTotalMismatch = await new RecordShareholderMovement(unitContext, {
    ...context,
  }).execute({
    ...execution,
    ...movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 10)]),
    key: "key",
  })
  expect(shareholderClassTotalMismatch).toBeInstanceOf(ConflictError)
  expect(shareholderClassTotalMismatch).toMatchObject({ code: "shareholder_class_total_mismatch" })
  expect(saved).toEqual([])
})
