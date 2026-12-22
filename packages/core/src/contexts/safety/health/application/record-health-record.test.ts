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
import { handlerAccess, guardOf } from "@open-base/core/safety/health/test/application.test-support"
import type { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"
import {
  checkupOf,
  interviewOf,
  resultOf,
  roundId,
  today,
  worker,
} from "@open-base/core/safety/health/test/health.test-support"

function fake(
  state: {
    current?: HealthRecord
    replay?: { snapshot: HealthRecord; revision: number }
    round?: boolean
  } = {},
) {
  const saved: Array<{ record: HealthRecordEntity; references: readonly object[] }> = []
  const records = {
    load: async () => state.replay ?? null,
    readState: async () =>
      state.current
        ? { record: state.current, revision: state.current.expected_revision + 1 }
        : null,
    hasOpenRound: async () => state.round ?? true,
    requireOpenRound: (id: string) => guardOf(`round:${id}`),
    requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
    save: async (record: HealthRecordEntity, _key: string, references: readonly object[]) => {
      saved.push({ record, references })
      return { id: record.id, revision: record.baseRevision + 1 }
    },
  }
  return {
    context: {
      access: handlerAccess,
      recordsRepository: repositoryFake(HealthRecordRepository, records),
    },
    saved,
  }
}

const preparation = {
  today,
  decidedByHuman: true,
  scopes: new Set<HealthScope>(["checkup", "interview", "stress_check"]),
  checkEmployee: async (employeeId: string) =>
    employeeId === worker ? [guardOf("employee")] : new NotFoundError("employee_not_found"),
  checkWorkingTime: async (_employeeId: string, ids: readonly string[]) =>
    ids.length ? [guardOf("working_time")] : new NotFoundError("working_time_not_found"),
}

test("健康診断の結果を、版と従業員を確かめる文と同じバッチで残す", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordHealthRecord(unitContext, { ...context, ...preparation }).execute({
      ...checkupOf(),
      key: "key",
    }),
  ).toEqual({
    id: checkupOf().id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf(`${checkupOf().id}:0`), guardOf("employee")])
})

test("受け持たない範囲の記録と無い記録は同じく見つからない", async () => {
  expect(
    await new RecordHealthRecord(unitContext, {
      ...fake().context,
      ...preparation,
      scopes: new Set<HealthScope>(["stress_check"]),
    }).execute({ ...checkupOf(), key: "key" }),
  ).toMatchObject({ constructor: NotFoundError, code: "health_record_not_found" })
  expect(
    await new RecordHealthRecord(unitContext, { ...fake().context, ...preparation }).execute({
      ...checkupOf({ expected_revision: 1, reason: "Corrected." }),
      key: "key",
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "health_record_not_found" })
})

test("AIの要求は読む前に拒否する", async () => {
  expect(
    await new RecordHealthRecord(unitContext, {
      ...fake().context,
      ...preparation,
      decidedByHuman: false,
    }).execute({ ...checkupOf(), key: "key" }),
  ).toMatchObject({ constructor: ForbiddenError, code: "health_human_handler_required" })
})

test("面接指導は勤務の記録の参照を勤務の公開操作で確かめ、同じバッチに並べる", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordHealthRecord(unitContext, { ...context, ...preparation }).execute({
      ...interviewOf(),
      key: "key",
    }),
  ).toEqual({
    id: interviewOf().id,
    revision: 1,
  })
  expect(saved[0]?.references).toContainEqual(guardOf("working_time"))
})

test("同意を得た結果は実施の記録を確かめ、取り消されていないことを同じバッチでも確かめる", async () => {
  const { context, saved } = fake()
  await new RecordHealthRecord(unitContext, { ...context, ...preparation }).execute({
    ...resultOf(),
    key: "key",
  })
  expect(saved[0]?.references).toContainEqual(guardOf(`round:${roundId}`))
  expect(
    await new RecordHealthRecord(unitContext, {
      ...fake({ round: false }).context,
      ...preparation,
    }).execute({
      ...resultOf(),
      key: "key",
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "stress_check_round_not_found" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、版の食い違いは競合", async () => {
  const replay = { snapshot: checkupOf(), revision: 1 }
  expect(
    await new RecordHealthRecord(unitContext, {
      ...fake({ replay }).context,
      ...preparation,
    }).execute({
      ...checkupOf(),
      key: "key",
    }),
  ).toEqual({
    id: checkupOf().id,
    revision: 1,
  })
  expect(
    await new RecordHealthRecord(unitContext, {
      ...fake({ replay }).context,
      ...preparation,
    }).execute({
      ...checkupOf({ abnormal_finding: false }),
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(
    await new RecordHealthRecord(unitContext, {
      ...fake({ current: checkupOf() }).context,
      ...preparation,
    }).execute({ ...checkupOf(), key: "key" }),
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
      ...preparation,
    }).execute({ ...checkupOf(), key: "key" }),
  ).toMatchObject({ constructor: UnavailableError, code: "health_record_content_unavailable" })
  expect(
    await new RecordHealthRecord(unitContext, {
      ...failing({ readState: async () => unavailable }),
      ...preparation,
    }).execute({ ...checkupOf({ expected_revision: 1, reason: "Corrected." }), key: "key" }),
  ).toMatchObject({ constructor: UnavailableError, code: "health_record_content_unavailable" })
  expect(saved).toEqual([])
  expect(
    await new RecordHealthRecord(unitContext, {
      ...failing({ save: async () => new UnavailableError("health_record_content_unavailable") }),
      ...preparation,
    }).execute({ ...checkupOf(), key: "key" }),
  ).toMatchObject({ constructor: UnavailableError, code: "health_record_content_unavailable" })
})
