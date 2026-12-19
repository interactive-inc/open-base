import { expect, test } from "vitest"
import { saveApplication } from "@open-base/core/talent/recruitment/application/save-application"
import {
  ApplicationEntity,
  type ApplicationSnapshot,
} from "@open-base/core/talent/recruitment/domain/entities/application.entity"
import type { ApplicationCommand } from "@open-base/core/talent/recruitment/domain/application-command"
import {
  applied,
  next,
  posting,
  selector,
} from "@open-base/core/talent/recruitment/domain/recruitment-command.test-support"

const guard = { kind: "posting-guard" } as unknown as D1PreparedStatement

function fake(state: {
  replay?: { snapshot: ApplicationSnapshot; revision: number }
  latest?: ApplicationSnapshot
  employeeId?: string
  exists?: boolean
}) {
  const saved: { snapshot: ApplicationSnapshot; references: readonly D1PreparedStatement[] }[] = []
  const calls: string[] = []
  const context = {
    applications: {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? "2026-06-01T00:00:00Z" : null,
      }),
      save: async (
        application: ApplicationEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ snapshot: application.snapshot, references })
        return { id: application.snapshot.id, revision: application.snapshot.expected_revision + 1 }
      },
    },
    postings: {
      read: async (id: string) =>
        id === posting.id ? { latest: { snapshot: posting, revision: 1 }, shown: posting } : null,
      requireLatest: (id: string, revision: number) => {
        calls.push(`${id}@${revision}`)
        return guard
      },
    },
    accountId: crypto.randomUUID(),
    employeeId: state.employeeId ?? selector,
    authorize: async () => {
      throw new Error("must not authorize")
    },
    employeeExists: async () => state.exists ?? true,
  }
  return { context, saved, calls }
}

function snapshotOf(previous: ApplicationSnapshot | null, command: ApplicationCommand) {
  const result = ApplicationEntity.change(previous, command, {
    accountId: crypto.randomUUID(),
    employeeId: selector,
    posting: { snapshot: posting, revision: 1 },
    shown: posting,
    approval: null,
  })
  if (typeof result === "string") throw new Error(result)
  return result.snapshot
}

test("受付は求人の最新の版が変わらないことを同じバッチで照合して保存する", async () => {
  const { context, saved, calls } = fake({})
  expect(await saveApplication(context, applied, crypto.randomUUID())).toEqual({
    id: applied.id,
    revision: 1,
  })
  expect(calls).toEqual([`${posting.id}@1`])
  expect(saved[0]?.references).toEqual([guard])
})

test("選考に関わらない人と、無い求人の応募を保存しない", async () => {
  const outsider = fake({ employeeId: crypto.randomUUID() })
  expect(await saveApplication(outsider.context, applied, crypto.randomUUID())).toBe(
    "recruitment_selector_required",
  )
  const missing = fake({})
  expect(
    await saveApplication(
      missing.context,
      { ...applied, posting_id: crypto.randomUUID() },
      crypto.randomUUID(),
    ),
  ).toBe("recruitment_posting_not_found")
  expect([...outsider.saved, ...missing.saved]).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いと古い版を拒否する", async () => {
  const snapshot = snapshotOf(null, applied)
  const { context, saved } = fake({ replay: { snapshot, revision: 1 } })
  expect(await saveApplication(context, applied, "key")).toEqual({ id: applied.id, revision: 1 })
  expect(
    await saveApplication(
      context,
      { ...applied, candidate: { ...applied.candidate, name: "Other" } },
      "key",
    ),
  ).toBe("idempotency_key_reused")
  const stale = fake({ latest: { ...snapshot, expected_revision: 1 } })
  expect(
    await saveApplication(
      stale.context,
      next(applied, { type: "advanced" }, { stage: "Interview" }),
      "k",
    ),
  ).toBe("recruitment_application_revision_conflict")
  expect([...saved, ...stale.saved]).toEqual([])
})

test("引き渡しは従業員台帳にいる従業員だけを指せる", async () => {
  const accepted: ApplicationSnapshot = {
    ...snapshotOf(null, applied),
    expected_revision: 4,
    status: "accepted",
    stage: "Final interview",
    offer: { conditions: posting.conditions, starts_on: "2026-10-01", response_due_on: null },
    response: { answer: "accepted", responded_on: "2026-07-10" },
    change: { type: "responded" },
    proposed_by: crypto.randomUUID(),
    approval: { application_number: 1, offer_revision: 3 },
    condition_differences: [],
  }
  const handover = next(
    accepted,
    { type: "handed_over" },
    {
      status: "handed_over",
      handover: { employee_id: crypto.randomUUID(), handed_over_on: "2026-07-11" },
    },
  )
  const missing = fake({ latest: accepted, exists: false })
  expect(await saveApplication(missing.context, handover, crypto.randomUUID())).toBe(
    "recruitment_handover_employee_not_found",
  )
  const found = fake({ latest: accepted })
  expect(await saveApplication(found.context, handover, crypto.randomUUID())).toEqual({
    id: applied.id,
    revision: 6,
  })
})
