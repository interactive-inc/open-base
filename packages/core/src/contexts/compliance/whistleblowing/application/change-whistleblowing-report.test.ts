import { expect, test } from "vitest"
import { UnavailableError } from "@open-base/core/lib/errors"
import { changeWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/change-whistleblowing-report"
import { guardOf } from "@open-base/core/compliance/whistleblowing/application/application.test-support"
import type { WhistleblowingReportRevisionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report.entity"
import type { WhistleblowingReportRevision } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import type { WhistleblowingReportState } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { reportId } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

const revision: WhistleblowingReportRevision = {
  id: reportId,
  expected_revision: 0,
  status: "investigating",
  outcome: null,
  reason: "Started the investigation.",
}

function fake(
  state: {
    current?: WhistleblowingReportState | null
    replay?: { snapshot: WhistleblowingReportRevision; revision: number }
  } = {},
) {
  const saved: Array<readonly D1PreparedStatement[]> = []
  const reports = {
    load: async () => state.replay ?? null,
    readState: async () =>
      state.current === undefined
        ? { kind: "public_interest" as const, status: "received" as const, revision: 0 }
        : state.current,
    requireRevision: (id: string, value: number) => guardOf(`${id}:${value}`),
    save: async (
      entity: WhistleblowingReportRevisionEntity,
      _key: string,
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push(references)
      return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
    },
  }
  return { context: { reports }, saved }
}

const human = { decidedByHuman: true }

test("担当者は読んだ版を同じバッチで確かめて通報の版を足す", async () => {
  const { context, saved } = fake()
  expect(await changeWhistleblowingReport(context, revision, "key", human)).toEqual({
    id: reportId,
    revision: 1,
  })
  expect(saved).toEqual([[guardOf(`${reportId}:0`)]])
})

test("受け持たない種類と無い通報は見つからないとし、古い版と人でない要求は拒否する", async () => {
  expect(
    await changeWhistleblowingReport(fake({ current: null }).context, revision, "key", human),
  ).toBe("whistleblowing_report_not_found")
  expect(
    await changeWhistleblowingReport(
      fake({ current: { kind: "other", status: "investigating", revision: 1 } }).context,
      revision,
      "key",
      human,
    ),
  ).toBe("catalog_write_conflict")
  expect(
    await changeWhistleblowingReport(fake().context, revision, "key", { decidedByHuman: false }),
  ).toBe("whistleblowing_human_handler_required")
  const replayed = fake({ replay: { snapshot: revision, revision: 1 } })
  expect(await changeWhistleblowingReport(replayed.context, revision, "key", human)).toEqual({
    id: reportId,
    revision: 1,
  })
  expect(
    await changeWhistleblowingReport(
      replayed.context,
      { ...revision, reason: "Other" },
      "key",
      human,
    ),
  ).toBe("idempotency_key_reused")
})

test("理由を開けないか暗号化できなければ、書かずに失敗を返す", async () => {
  const unavailable = new UnavailableError("unavailable", "whistleblowing_content_unavailable")
  const { context } = fake()
  type Reports = Parameters<typeof changeWhistleblowingReport>[0]["reports"]
  const failing = (patch: Partial<Reports>) => ({
    reports: { ...context.reports, ...patch } as Reports,
  })
  expect(
    await changeWhistleblowingReport(
      failing({ load: async () => unavailable }),
      revision,
      "key",
      human,
    ),
  ).toBe("whistleblowing_content_unavailable")
  // 通報の中身を今の鍵で開けなければ、鍵が違うとして版を足さない。
  expect(
    await changeWhistleblowingReport(
      failing({ readState: async () => unavailable }),
      revision,
      "key",
      human,
    ),
  ).toBe("whistleblowing_content_unavailable")
  expect(
    await changeWhistleblowingReport(
      failing({ save: async () => "whistleblowing_content_unavailable" as const }),
      revision,
      "key",
      human,
    ),
  ).toBe("whistleblowing_content_unavailable")
})
