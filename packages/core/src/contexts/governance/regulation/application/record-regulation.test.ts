import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { expect, test } from "vitest"
import { RecordRegulation } from "@open-base/core/governance/regulation/application/record-regulation"
import { RegulationEntity } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import type { RegulationSnapshot } from "@open-base/core/governance/regulation/lib/stored-regulation-rules"
import type { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import {
  submissionFor,
  approver,
  documentOf,
  draftOf,
  drafter,
  owner,
} from "@open-base/core/governance/regulation/test/regulation.test-support"

const execution = {
  accountId: approver,
  procedure: "regulation_review@1",
  submission: null,
  isRenewalOwnerActive: true,
}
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
  } = {},
) {
  const saved: RegulationEntity[] = []
  const context = {
    regulationsRepository: repositoryFake(RegulationRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      save: async (regulation: RegulationEntity) => {
        saved.push(regulation)
        return { id: regulation.id, revision: regulation.baseRevision + 1 }
      },
    }),
  }
  return { context, saved }
}

test("下書きは更新の担当者の在籍を確かめ、新しい原本を保存へ渡す", async () => {
  const { context, saved } = fake()
  const draft = draftOf({ documents: [documentOf()] })
  expect(
    await new RecordRegulation(unitContext, context).execute({
      ...execution,
      ...draft,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(saved[0]!.addedDocuments).toHaveLength(1)
  expect(saved[0]!.draftedBy).toBe(approver)
  const absent = fake()
  const regulationRenewalOwnerUnavailable = await new RecordRegulation(
    unitContext,
    absent.context,
  ).execute({
    ...execution,
    ...draftOf(),
    isRenewalOwnerActive: false,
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
  const { context, saved } = fake({ latest })
  const result = await new RecordRegulation(unitContext, context).execute({
    ...execution,
    isRenewalOwnerActive: false,
    ...draft,
    expected_revision: 1,
    change: { type: "established", application_number: 7 },
    reason: "Approved",
    submission: submissionFor(RegulationEntity.approvalPayloadOf(latest)!),
    key: crypto.randomUUID(),
  })
  expect(result).toEqual({ id: draft.id, revision: 2 })
  expect(toRegulationRecord(saved[0]!)).toMatchObject({
    status: "established",
    version: 1,
  })
})

test("承認が確かめられないときと合わないときは、別の符号で断って保存しない", async () => {
  const draft = draftOf()
  const refusals = [
    [new UnavailableError("approval_unavailable"), "regulation_approval_unavailable"],
    [new ConflictError("approval_invalid"), "regulation_approval_invalid"],
  ] as const
  for (const [refusal, code] of refusals) {
    const { context, saved } = fake({ latest: draftSnapshot(draft) })
    const result = await new RecordRegulation(unitContext, context).execute({
      ...execution,
      ...draft,
      expected_revision: 1,
      change: { type: "established", application_number: 7 },
      reason: "Approved",
      submission: refusal,
      key: crypto.randomUUID(),
    })
    expect(result).toMatchObject({ code })
    expect(saved).toEqual([])
  }
})

test("同じ鍵の再送は保存済みの版を返し、内容が違えば拒否し、古い版の前提は競合にする", async () => {
  const draft = draftOf()
  const snapshot = draftSnapshot(draft)
  const replayed = fake({ replay: { snapshot, revision: 1 } })
  expect(
    await new RecordRegulation(unitContext, replayed.context).execute({
      ...execution,
      ...draft,
      key: "key",
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordRegulation(unitContext, replayed.context).execute({
    ...execution,
    ...draft,
    title: "Other",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  const stale = fake({ latest: snapshot })
  const regulationRevisionConflict = await new RecordRegulation(unitContext, stale.context).execute(
    {
      ...execution,
      ...draft,
      key: "key",
    },
  )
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
