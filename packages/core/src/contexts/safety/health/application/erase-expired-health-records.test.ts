import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { HealthErasureRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-erasure.repository"
import { type HealthRecordType } from "@open-base/core/safety/health/lib/health-record-rules"
import { erasureAccess } from "@open-base/core/safety/health/test/application.test-support"
import { expect, test } from "vitest"
import { EraseExpiredHealthRecords } from "@open-base/core/safety/health/application/erase-expired-health-records"
import { worker } from "@open-base/core/safety/health/test/health.test-support"

type HealthErasureCandidate = Readonly<{
  id: string
  type: HealthRecordType
  revision: number
  lastRecordedOn: string
}>

type HealthErasureTarget = HealthErasureCandidate &
  Readonly<{
    retainUntil: string
  }>

function fake(candidates: HealthErasureCandidate[], conflict = false) {
  const erased: HealthErasureTarget[][] = []
  return {
    erased,
    context: {
      access: erasureAccess,
      erasuresRepository: repositoryFake(HealthErasureRepository, {
        readCandidates: async () => candidates,
        erase: async (targets: ReadonlyArray<HealthErasureTarget>) => {
          erased.push([...targets])
          return conflict ? new ConflictError("catalog_write_conflict") : { erased: targets.length }
        },
      }),
    },
  }
}

const command = { employee_id: worker, privacy_action_id: crypto.randomUUID() }
const old = {
  id: crypto.randomUUID(),
  type: "checkup" as const,
  revision: 2,
  lastRecordedOn: "2020-04-01",
}
const recent = {
  id: crypto.randomUUID(),
  type: "stress_check_result" as const,
  revision: 1,
  lastRecordedOn: "2026-04-01",
}

test("保存の最後の日を過ぎた記録だけを消し、期間の中の記録は数と最後の日だけを返す", async () => {
  const { context, erased } = fake([old, recent])
  expect(
    await new EraseExpiredHealthRecords(unitContext, context).execute({
      ...command,
      context: {
        today: "2027-04-10",
        decidedByHuman: true,
      },
    }),
  ).toEqual({ erased: 1, retained: 1, retained_until: "2031-04-01" })
  expect(erased[0]).toEqual([{ ...old, retainUntil: "2025-04-01" }])
})

test("保存の最後の日の当日は消さず、消すものが無ければ消去の文を作らない", async () => {
  const { context, erased } = fake([{ ...old, lastRecordedOn: "2022-04-10" }])
  expect(
    await new EraseExpiredHealthRecords(unitContext, context).execute({
      ...command,
      context: {
        today: "2027-04-10",
        decidedByHuman: true,
      },
    }),
  ).toEqual({ erased: 0, retained: 1, retained_until: "2027-04-10" })
  expect(erased).toEqual([])
})

test("AIの要求と、読んだ後に版が足された競合は消さない", async () => {
  expect(
    await new EraseExpiredHealthRecords(unitContext, fake([old]).context).execute({
      ...command,
      context: {
        today: "2027-04-10",
        decidedByHuman: false,
      },
    }),
  ).toMatchObject({ constructor: ForbiddenError, code: "health_human_required" })
  expect(
    await new EraseExpiredHealthRecords(unitContext, fake([old], true).context).execute({
      ...command,
      context: {
        today: "2027-04-10",
        decidedByHuman: true,
      },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})
