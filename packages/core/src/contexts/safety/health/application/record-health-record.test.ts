import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"
import { type HealthRecord } from "@open-base/core/safety/health/lib/health-record-rules"
import { type HealthScope } from "@open-base/core/safety/health/lib/health-designation-rules"
import { expect, test } from "vitest"
import { RecordHealthRecord } from "@open-base/core/safety/health/application/record-health-record"
import { testSealer } from "@open-base/core/safety/health/test/application.test-support"
import type { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"
import {
  checkupOf,
  interviewOf,
  resultOf,
  today,
} from "@open-base/core/safety/health/test/health.test-support"

function fake(
  state: {
    current?: HealthRecord
    replay?: { snapshot: HealthRecord; revision: number }
    round?: boolean
  } = {},
) {
  const saved: string[] = []
  const records = {
    load: async () => state.replay ?? null,
    readState: async () =>
      state.current
        ? { record: state.current, revision: state.current.expected_revision + 1 }
        : null,
    hasOpenRound: async () => state.round ?? true,
    save: async (record: HealthRecordEntity) => {
      saved.push(record.id)
      return { id: record.id, revision: record.baseRevision + 1 }
    },
  }
  return {
    context: {
      contents: testSealer,
      recordsRepository: repositoryFake(HealthRecordRepository, records),
    },
    saved,
  }
}

const requested = {
  key: "key",
  today,
  decidedByHuman: true,
  scopes: new Set<HealthScope>(["checkup", "interview", "stress_check"]),
  isEmployeeRegistered: true,
  areWorkingTimeRecordsOwned: true,
}

test("健康診断の結果を、従業員を確かめてから残す", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordHealthRecord(unitContext, context).execute({
      ...checkupOf(),
      ...requested,
    }),
  ).toEqual({
    id: checkupOf().id,
    revision: 1,
  })
  expect(saved).toEqual([checkupOf().id])
  expect(
    await new RecordHealthRecord(unitContext, context).execute({
      ...checkupOf(),
      ...requested,
      isEmployeeRegistered: false,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
  expect(saved).toEqual([checkupOf().id])
})

test("受け持たない範囲の記録と無い記録は同じく見つからない", async () => {
  expect(
    await new RecordHealthRecord(unitContext, fake().context).execute({
      ...checkupOf(),
      ...requested,
      scopes: new Set<HealthScope>(["stress_check"]),
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "health_record_not_found" })
  expect(
    await new RecordHealthRecord(unitContext, fake().context).execute({
      ...checkupOf({ expected_revision: 1, reason: "Corrected." }),
      ...requested,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "health_record_not_found" })
})

test("AIの要求は読む前に拒否する", async () => {
  expect(
    await new RecordHealthRecord(unitContext, fake().context).execute({
      ...checkupOf(),
      ...requested,
      decidedByHuman: false,
    }),
  ).toMatchObject({ constructor: ForbiddenError, code: "health_human_handler_required" })
})

test("面接指導は勤務の記録の参照を確かめ、その従業員のものでなければ残さない", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordHealthRecord(unitContext, context).execute({
      ...interviewOf(),
      ...requested,
    }),
  ).toEqual({
    id: interviewOf().id,
    revision: 1,
  })
  expect(
    await new RecordHealthRecord(unitContext, context).execute({
      ...interviewOf(),
      ...requested,
      areWorkingTimeRecordsOwned: false,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "working_time_not_found" })
  expect(saved).toEqual([interviewOf().id])
})

test("同意を得た結果は取り消していない実施の記録を確かめてから残す", async () => {
  const { context, saved } = fake()
  await new RecordHealthRecord(unitContext, context).execute({
    ...resultOf(),
    ...requested,
  })
  expect(saved).toEqual([resultOf().id])
  expect(
    await new RecordHealthRecord(unitContext, fake({ round: false }).context).execute({
      ...resultOf(),
      ...requested,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "stress_check_round_not_found" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、版の食い違いは競合", async () => {
  const replay = { snapshot: checkupOf(), revision: 1 }
  expect(
    await new RecordHealthRecord(unitContext, fake({ replay }).context).execute({
      ...checkupOf(),
      ...requested,
      isEmployeeRegistered: false,
      areWorkingTimeRecordsOwned: false,
    }),
  ).toEqual({
    id: checkupOf().id,
    revision: 1,
  })
  expect(
    await new RecordHealthRecord(unitContext, fake({ replay }).context).execute({
      ...checkupOf({ abnormal_finding: false }),
      ...requested,
      isEmployeeRegistered: false,
      areWorkingTimeRecordsOwned: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(
    await new RecordHealthRecord(unitContext, {
      ...fake({ current: checkupOf() }).context,
    }).execute({ ...checkupOf(), ...requested }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("暗号化した項目を開けないか暗号化できなければ、書かずに失敗を返す", async () => {
  const unavailable = new UnavailableError("unavailable", "health_record_content_unavailable")
  const { context, saved } = fake()
  type Records = ConstructorParameters<typeof RecordHealthRecord>[1]["recordsRepository"]
  const failing = (patch: Partial<Records>) => ({
    ...context,
    recordsRepository: repositoryFake(HealthRecordRepository, patch, context.recordsRepository),
  })
  expect(
    await new RecordHealthRecord(unitContext, {
      ...failing({ load: async () => unavailable }),
    }).execute({ ...checkupOf(), ...requested }),
  ).toMatchObject({ constructor: UnavailableError, code: "health_record_content_unavailable" })
  expect(
    await new RecordHealthRecord(unitContext, {
      ...failing({ readState: async () => unavailable }),
    }).execute({ ...checkupOf({ expected_revision: 1, reason: "Corrected." }), ...requested }),
  ).toMatchObject({ constructor: UnavailableError, code: "health_record_content_unavailable" })
  expect(saved).toEqual([])
  expect(
    await new RecordHealthRecord(unitContext, {
      ...failing({ save: async () => new UnavailableError("health_record_content_unavailable") }),
    }).execute({ ...checkupOf(), ...requested }),
  ).toMatchObject({ constructor: UnavailableError, code: "health_record_content_unavailable" })
})
