import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { RegulationAttachmentAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-attachment.adapter"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { expect, test } from "vitest"
import { RecordRegulation } from "@open-base/core/governance/regulation/application/record-regulation"
import {
  RegulationEntity,
  type RegulationSnapshot,
} from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import type { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import {
  approvalFor,
  approver,
  documentOf,
  draftOf,
  drafter,
  owner,
} from "@open-base/core/governance/regulation/test/regulation.test-support"

const approvalGuard = fakeWriteEffect({ name: "approval" })
const documentGuard = fakeWriteEffect({ name: "document" })
const recordedAt = "2027-03-20T00:00:00.000Z"

function draftSnapshot(command: Readonly<RegulationChangeValue> = draftOf()) {
  const entity = RegulationEntity.change(null, command, { accountId: drafter, approval: null })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return toRegulationRecord(entity)
}

function fake(
  state: {
    latest?: RegulationSnapshot | null
    replay?: { snapshot: RegulationSnapshot; revision: number }
    active?: boolean
  } = {},
) {
  const saved: Array<{ regulation: RegulationEntity; references: readonly object[] }> = []
  const calls: string[] = []
  const context = {
    regulationsRepository: repositoryFake(RegulationRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      save: async (regulation: RegulationEntity, _key: string, references: readonly object[]) => {
        saved.push({ regulation, references })
        return { id: regulation.id, revision: regulation.baseRevision + 1 }
      },
    }),
  }
  const dependencies = {
    now: new Date("2028-03-10T00:00:00Z"),
    accountId: approver,
    authorize: async (number: number, author: string, submittedAt: string) => {
      calls.push(`authorize:${number}:${author}:${submittedAt}`)
      const payload = state.latest && RegulationEntity.approvalPayloadOf(state.latest)
      if (!payload) {
        throw new Error("no payload")
      }
      return { approval: approvalFor(payload, { number }), guard: approvalGuard }
    },
    isActiveEmployee: async (employeeId: string) => {
      calls.push(`employee:${employeeId}`)
      return state.active ?? true
    },
    attachmentAdapter: repositoryFake(RegulationAttachmentAdapter, {
      documents: async (input) => {
        calls.push(`documents:${input.added.length}`)
        return [documentGuard]
      },
    }),
  }
  return { context, dependencies, saved, calls }
}

test("下書きは更新の担当者の在籍を確かめ、新しい原本の照合を保存と同じバッチに並べる", async () => {
  const { context, dependencies, saved, calls } = fake()
  const draft = draftOf({ documents: [documentOf()] })
  expect(
    await new RecordRegulation(unitContext, { ...context, ...dependencies }).execute({
      ...draft,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(calls).toEqual([`employee:${owner}`, "documents:1"])
  expect(saved[0]!.references).toEqual([documentGuard])
  expect(saved[0]!.regulation.draftedBy).toBe(approver)
  const absent = fake({ active: false })
  const regulationRenewalOwnerUnavailable = await new RecordRegulation(unitContext, {
    ...absent.context,
    ...absent.dependencies,
  }).execute({
    ...draftOf(),
    key: crypto.randomUUID(),
  })
  expect(regulationRenewalOwnerUnavailable).toBeInstanceOf(ConflictError)
  expect(regulationRenewalOwnerUnavailable).toMatchObject({
    code: "regulation_renewal_owner_unavailable",
  })
  expect(absent.saved).toEqual([])
})

test("担当者を変えない下書きは在籍を確かめず、確定は下書きの記録の時刻で承認を確かめる", async () => {
  const draft = draftOf()
  const latest = draftSnapshot(draft)
  const { context, dependencies, saved, calls } = fake({ latest })
  const result = await new RecordRegulation(unitContext, { ...context, ...dependencies }).execute({
    ...draft,
    expected_revision: 1,
    change: { type: "established", application_number: 7 },
    reason: "Approved",
    key: crypto.randomUUID(),
  })
  expect(result).toEqual({ id: draft.id, revision: 2 })
  expect(calls).toEqual([`authorize:7:${drafter}:${recordedAt}`])
  expect(saved[0]!.references).toEqual([approvalGuard])
  expect(toRegulationRecord(saved[0]!.regulation)).toMatchObject({
    status: "established",
    version: 1,
  })
})

test("同じ鍵の再送は保存済みの版を返し、内容が違えば拒否し、古い版の前提は競合にする", async () => {
  const draft = draftOf()
  const snapshot = draftSnapshot(draft)
  const replayed = fake({ replay: { snapshot, revision: 1 } })
  expect(
    await new RecordRegulation(unitContext, {
      ...replayed.context,
      ...replayed.dependencies,
    }).execute({
      ...draft,
      key: "key",
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordRegulation(unitContext, {
    ...replayed.context,
    ...replayed.dependencies,
  }).execute({
    ...draft,
    title: "Other",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  const stale = fake({ latest: snapshot })
  const regulationRevisionConflict = await new RecordRegulation(unitContext, {
    ...stale.context,
    ...stale.dependencies,
  }).execute({
    ...draft,
    key: "key",
  })
  expect(regulationRevisionConflict).toBeInstanceOf(ConflictError)
  expect(regulationRevisionConflict).toMatchObject({ code: "regulation_revision_conflict" })
  expect(replayed.saved).toEqual([])
  expect(stale.saved).toEqual([])
})

function toRegulationRecord(value: RegulationEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    kind: value.kind,
    title: value.title,
    body: value.body,
    effective_from: value.effectiveFrom,
    effective_until: value.effectiveUntil,
    limits: value.limits,
    documents: value.documents,
    renewal: value.renewal,
    amendment_summary: value.amendmentSummary,
    change: value.change,
    reason: value.reason,
    status: value.status,
    drafted_by: value.draftedBy,
    version: value.version,
    established: value.established,
  }
}
