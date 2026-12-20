import { expect, test } from "vitest"
import { recordHealthRecord } from "@open-base/core/safety/health/application/record-health-record"
import { guardOf } from "@open-base/core/safety/health/application/application.test-support"
import { UnavailableError } from "@open-base/core/lib/errors"
import type { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"
import type { HealthRecord, HealthScope } from "@open-base/core/safety/health/domain/health-command"
import {
  checkupOf,
  interviewOf,
  resultOf,
  roundId,
  today,
  worker,
} from "@open-base/core/safety/health/domain/health.test-support"

function fake(
  state: {
    current?: HealthRecord
    replay?: { snapshot: HealthRecord; revision: number }
    round?: boolean
  } = {},
) {
  const saved: Array<{ record: HealthRecordEntity; references: readonly D1PreparedStatement[] }> =
    []
  const records = {
    load: async () => state.replay ?? null,
    readState: async () =>
      state.current
        ? { record: state.current, revision: state.current.expected_revision + 1 }
        : null,
    hasOpenRound: async () => state.round ?? true,
    requireOpenRound: (id: string) => guardOf(`round:${id}`),
    requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
    save: async (
      record: HealthRecordEntity,
      _key: string,
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push({ record, references })
      return { id: record.snapshot.id, revision: record.snapshot.expected_revision + 1 }
    },
  }
  return { context: { records }, saved }
}

const preparation = {
  today,
  decidedByHuman: true,
  scopes: new Set<HealthScope>(["checkup", "interview", "stress_check"]),
  checkEmployee: async (employeeId: string) =>
    employeeId === worker ? [guardOf("employee")] : ("employee_not_found" as const),
  checkWorkingTime: async (_employeeId: string, ids: readonly string[]) =>
    ids.length ? [guardOf("working_time")] : ("working_time_not_found" as const),
}

test("健康診断の結果を、版と従業員を確かめる文と同じバッチで残す", async () => {
  const { context, saved } = fake()
  expect(await recordHealthRecord(context, checkupOf(), "key", preparation)).toEqual({
    id: checkupOf().id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf(`${checkupOf().id}:0`), guardOf("employee")])
})

test("受け持たない範囲の記録と無い記録は同じく見つからない", async () => {
  expect(
    await recordHealthRecord(fake().context, checkupOf(), "key", {
      ...preparation,
      scopes: new Set<HealthScope>(["stress_check"]),
    }),
  ).toBe("health_record_not_found")
  expect(
    await recordHealthRecord(
      fake().context,
      checkupOf({ expected_revision: 1, reason: "Corrected." }),
      "key",
      preparation,
    ),
  ).toBe("health_record_not_found")
})

test("AIの要求は読む前に拒否する", async () => {
  expect(
    await recordHealthRecord(fake().context, checkupOf(), "key", {
      ...preparation,
      decidedByHuman: false,
    }),
  ).toBe("health_human_handler_required")
})

test("面接指導は勤務の記録の参照を勤務の公開操作で確かめ、同じバッチに並べる", async () => {
  const { context, saved } = fake()
  expect(await recordHealthRecord(context, interviewOf(), "key", preparation)).toEqual({
    id: interviewOf().id,
    revision: 1,
  })
  expect(saved[0]?.references).toContainEqual(guardOf("working_time"))
})

test("同意を得た結果は実施の記録を確かめ、取り消されていないことを同じバッチでも確かめる", async () => {
  const { context, saved } = fake()
  await recordHealthRecord(context, resultOf(), "key", preparation)
  expect(saved[0]?.references).toContainEqual(guardOf(`round:${roundId}`))
  expect(
    await recordHealthRecord(fake({ round: false }).context, resultOf(), "key", preparation),
  ).toBe("stress_check_round_not_found")
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、版の食い違いは競合", async () => {
  const replay = { snapshot: checkupOf(), revision: 1 }
  expect(
    await recordHealthRecord(fake({ replay }).context, checkupOf(), "key", preparation),
  ).toEqual({
    id: checkupOf().id,
    revision: 1,
  })
  expect(
    await recordHealthRecord(
      fake({ replay }).context,
      checkupOf({ abnormal_finding: false }),
      "key",
      preparation,
    ),
  ).toBe("idempotency_key_reused")
  expect(
    await recordHealthRecord(
      fake({ current: checkupOf() }).context,
      checkupOf(),
      "key",
      preparation,
    ),
  ).toBe("catalog_write_conflict")
})

test("暗号化した項目を開けないか暗号化できなければ、書かずに失敗を返す", async () => {
  const unavailable = new UnavailableError("unavailable", "health_record_content_unavailable")
  const { context, saved } = fake()
  type Records = Parameters<typeof recordHealthRecord>[0]["records"]
  const failing = (patch: Partial<Records>) => ({
    records: { ...context.records, ...patch } as Records,
  })
  expect(
    await recordHealthRecord(
      failing({ load: async () => unavailable }),
      checkupOf(),
      "key",
      preparation,
    ),
  ).toBe("health_record_content_unavailable")
  expect(
    await recordHealthRecord(
      failing({ readState: async () => unavailable }),
      checkupOf({ expected_revision: 1, reason: "Corrected." }),
      "key",
      preparation,
    ),
  ).toBe("health_record_content_unavailable")
  expect(saved).toEqual([])
  expect(
    await recordHealthRecord(
      failing({ save: async () => "health_record_content_unavailable" as const }),
      checkupOf(),
      "key",
      preparation,
    ),
  ).toBe("health_record_content_unavailable")
})
