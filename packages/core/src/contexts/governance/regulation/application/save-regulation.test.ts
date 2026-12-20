import { expect, test } from "vitest"
import {
  saveRegulation,
  type RegulationPreparation,
} from "@open-base/core/governance/regulation/application/save-regulation"
import {
  RegulationEntity,
  regulationApprovalPayloadOf,
  type RegulationSnapshot,
} from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import type { RegulationCommand } from "@open-base/core/governance/regulation/domain/regulation-command"
import {
  approvalFor,
  approver,
  documentOf,
  draftOf,
  drafter,
  owner,
} from "@open-base/core/governance/regulation/domain/regulation.test-support"

const approvalGuard = { name: "approval" } as unknown as D1PreparedStatement
const documentGuard = { name: "document" } as unknown as D1PreparedStatement
const recordedAt = "2027-03-20T00:00:00.000Z"

function draftSnapshot(command: RegulationCommand = draftOf()) {
  const entity = RegulationEntity.change(null, command, { accountId: drafter, approval: null })
  if (typeof entity === "string") throw new Error(entity)
  return entity.snapshot
}

function fake(
  state: {
    latest?: RegulationSnapshot | null
    replay?: { snapshot: RegulationSnapshot; revision: number }
    active?: boolean
  } = {},
) {
  const saved: Array<{ regulation: RegulationEntity; references: readonly D1PreparedStatement[] }> =
    []
  const calls: string[] = []
  const context = {
    regulations: {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      save: async (
        regulation: RegulationEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ regulation, references })
        return { id: regulation.snapshot.id, revision: regulation.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation: RegulationPreparation = {
    accountId: approver,
    authorize: async (number, author, submittedAt) => {
      calls.push(`authorize:${number}:${author}:${submittedAt}`)
      const payload = state.latest && regulationApprovalPayloadOf(state.latest)
      if (!payload) throw new Error("no payload")
      return { approval: approvalFor(payload, { number }), guard: approvalGuard }
    },
    isActiveEmployee: async (employeeId) => {
      calls.push(`employee:${employeeId}`)
      return state.active ?? true
    },
    documents: async (added) => {
      calls.push(`documents:${added.length}`)
      return [documentGuard]
    },
  }
  return { context, preparation, saved, calls }
}

test("下書きは更新の担当者の在籍を確かめ、新しい原本の照合を保存と同じバッチに並べる", async () => {
  const { context, preparation, saved, calls } = fake()
  const draft = draftOf({ documents: [documentOf()] })
  expect(await saveRegulation(context, draft, crypto.randomUUID(), preparation)).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(calls).toEqual([`employee:${owner}`, "documents:1"])
  expect(saved[0]!.references).toEqual([documentGuard])
  expect(saved[0]!.regulation.snapshot.drafted_by).toBe(approver)
  const absent = fake({ active: false })
  expect(
    await saveRegulation(absent.context, draftOf(), crypto.randomUUID(), absent.preparation),
  ).toBe("regulation_renewal_owner_unavailable")
  expect(absent.saved).toEqual([])
})

test("担当者を変えない下書きは在籍を確かめず、確定は下書きの記録の時刻で承認を確かめる", async () => {
  const draft = draftOf()
  const latest = draftSnapshot(draft)
  const { context, preparation, saved, calls } = fake({ latest })
  const result = await saveRegulation(
    context,
    {
      ...draft,
      expected_revision: 1,
      change: { type: "established", application_number: 7 },
      reason: "Approved",
    },
    crypto.randomUUID(),
    preparation,
  )
  expect(result).toEqual({ id: draft.id, revision: 2 })
  expect(calls).toEqual([`authorize:7:${drafter}:${recordedAt}`])
  expect(saved[0]!.references).toEqual([approvalGuard])
  expect(saved[0]!.regulation.snapshot).toMatchObject({ status: "established", version: 1 })
})

test("同じ鍵の再送は保存済みの版を返し、内容が違えば拒否し、古い版の前提は競合にする", async () => {
  const draft = draftOf()
  const snapshot = draftSnapshot(draft)
  const replayed = fake({ replay: { snapshot, revision: 1 } })
  expect(await saveRegulation(replayed.context, draft, "key", replayed.preparation)).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(
    await saveRegulation(
      replayed.context,
      { ...draft, title: "Other" },
      "key",
      replayed.preparation,
    ),
  ).toBe("idempotency_key_reused")
  const stale = fake({ latest: snapshot })
  expect(await saveRegulation(stale.context, draft, "key", stale.preparation)).toBe(
    "regulation_revision_conflict",
  )
  expect(replayed.saved).toEqual([])
  expect(stale.saved).toEqual([])
})
