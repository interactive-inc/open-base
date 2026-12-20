import { expect, test } from "vitest"
import { UnavailableError } from "@open-base/core/lib/errors"
import { saveWhistleblowingExclusion } from "@open-base/core/compliance/whistleblowing/application/save-whistleblowing-exclusion"
import { guardOf } from "@open-base/core/compliance/whistleblowing/application/application.test-support"
import type { WhistleblowingExclusionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import type { WhistleblowingExclusion } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import type { WhistleblowingReportState } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import {
  designee,
  proposer,
  reportId,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

const exclusion: WhistleblowingExclusion = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  expected_revision: 0,
  report_id: reportId,
  employee_id: designee,
  basis: "recorded",
  status: "excluded",
  reason: "Close relation to the matter.",
}

function fake(
  state: {
    report?: WhistleblowingReportState | null
    current?: { snapshot: WhistleblowingExclusion; revision: number } | null
    replay?: { snapshot: WhistleblowingExclusion; revision: number }
    open?: boolean
  } = {},
) {
  const saved: Array<readonly D1PreparedStatement[]> = []
  const designated: string[] = []
  const context = {
    reports: {
      readState: async () =>
        state.report === undefined
          ? { kind: "public_interest" as const, status: "received" as const, revision: 0 }
          : state.report,
    },
    exclusions: {
      load: async () => ({ replay: state.replay ?? null, current: state.current ?? null }),
      hasOpen: async () => state.open ?? false,
      requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
      save: async (
        entity: WhistleblowingExclusionEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push(references)
        return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation = {
    actorEmployeeId: proposer,
    decidedByHuman: true,
    isDesignated: async (employeeId: string) => {
      designated.push(employeeId)
      return true
    },
  }
  return { context, preparation, saved, designated }
}

test("ほかの担当者を外し、読んだ版を同じバッチで確かめる", async () => {
  const { context, preparation, saved, designated } = fake()
  expect(await saveWhistleblowingExclusion(context, exclusion, "key", preparation)).toEqual({
    id: exclusion.id,
    revision: 1,
  })
  expect(saved).toEqual([[guardOf(`${exclusion.id}:0`)]])
  expect(designated).toEqual([designee])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const replay = { snapshot: exclusion, revision: 1 }
  expect(
    await saveWhistleblowingExclusion(
      fake({ replay }).context,
      exclusion,
      "key",
      fake().preparation,
    ),
  ).toEqual({ id: exclusion.id, revision: 1 })
  expect(
    await saveWhistleblowingExclusion(
      fake({ replay }).context,
      { ...exclusion, reason: "Other." },
      "key",
      fake().preparation,
    ),
  ).toBe("idempotency_key_reused")
})

test("見つからない通報、古い版、外したままの記録、別の通報の記録は拒否する", async () => {
  const { preparation } = fake()
  expect(
    await saveWhistleblowingExclusion(
      fake({ report: null }).context,
      exclusion,
      "key",
      preparation,
    ),
  ).toBe("whistleblowing_report_not_found")
  expect(
    await saveWhistleblowingExclusion(
      fake({ current: { snapshot: exclusion, revision: 1 } }).context,
      exclusion,
      "key",
      preparation,
    ),
  ).toBe("catalog_write_conflict")
  expect(
    await saveWhistleblowingExclusion(fake({ open: true }).context, exclusion, "key", preparation),
  ).toBe("whistleblowing_exclusion_exists")
  expect(
    await saveWhistleblowingExclusion(
      fake({
        current: {
          snapshot: { ...exclusion, report_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" },
          revision: 1,
        },
      }).context,
      { ...exclusion, expected_revision: 1, status: "lifted" },
      "key",
      preparation,
    ),
  ).toBe("whistleblowing_exclusion_content_fixed")
})

test("取り消しは外された本人には許さず、ほかの担当者には許す", async () => {
  const current = { snapshot: exclusion, revision: 1 }
  const lifted = { ...exclusion, expected_revision: 1, status: "lifted" as const }
  const { context, preparation } = fake({ current })
  expect(
    await saveWhistleblowingExclusion(context, lifted, "key", {
      ...preparation,
      actorEmployeeId: designee,
    }),
  ).toBe("whistleblowing_exclusion_self_lift")
  expect(await saveWhistleblowingExclusion(context, lifted, "key", preparation)).toEqual({
    id: exclusion.id,
    revision: 2,
  })
})

test("理由を開けないか暗号化できなければ、書かずに失敗を返す", async () => {
  const unavailable = new UnavailableError("unavailable", "whistleblowing_content_unavailable")
  const { context, preparation, saved } = fake()
  type Exclusions = Parameters<typeof saveWhistleblowingExclusion>[0]["exclusions"]
  const failing = (patch: Partial<Exclusions>) => ({
    ...context,
    exclusions: { ...context.exclusions, ...patch } as Exclusions,
  })
  expect(
    await saveWhistleblowingExclusion(
      failing({ load: async () => unavailable }),
      exclusion,
      "key",
      preparation,
    ),
  ).toBe("whistleblowing_content_unavailable")
  expect(
    await saveWhistleblowingExclusion(
      { ...context, reports: { readState: async () => unavailable } },
      exclusion,
      "key",
      preparation,
    ),
  ).toBe("whistleblowing_content_unavailable")
  expect(saved).toEqual([])
  expect(
    await saveWhistleblowingExclusion(
      failing({ save: async () => "whistleblowing_content_unavailable" as const }),
      exclusion,
      "key",
      preparation,
    ),
  ).toBe("whistleblowing_content_unavailable")
})
