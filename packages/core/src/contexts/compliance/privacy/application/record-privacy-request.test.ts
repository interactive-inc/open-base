import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { type PrivacyRequestValue } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import type { PrivacyVerificationState } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"
import { expect, test } from "vitest"
import { submissionEvidence } from "@open-base/core/system/workflow/test/approved-submission.test-support"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { RecordPrivacyRequest } from "@open-base/core/compliance/privacy/application/record-privacy-request"
import { authorId, stateOf } from "@open-base/core/compliance/privacy/test/application.test-support"
import { privacyApprovalRules } from "@open-base/core/compliance/privacy/lib/privacy-approval-rules"
import type { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import {
  nextOf,
  now,
  requestOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

type PrivacyRequestState = Readonly<{
  request: Readonly<PrivacyRequestValue>
  revision: number
  recordedAt: string
  actorAccountId: string
  verification: PrivacyVerificationState
}>

const execution = {
  now,
  decidedByHuman: true,
  procedure: "privacy_review@1",
  submission: null,
  isRequesterPersonKnown: true,
  isRequesterEmployeeKnown: true,
}

function fake(
  input: {
    state?: PrivacyRequestState
    replay?: { snapshot: Readonly<PrivacyRequestValue>; revision: number }
  } = {},
) {
  const saved: PrivacyRequestEntity[] = []
  const context = {
    requestsRepository: repositoryFake(PrivacyRequestRepository, {
      load: async () => ({ replay: input.replay ?? null, state: input.state ?? null }),
      save: async (request: PrivacyRequestEntity) => {
        saved.push(request)
        return { id: request.id, revision: request.baseRevision + 1 }
      },
    }),
  }
  return { context, saved }
}

test("最初の版は請求者を確かめてから保存する", async () => {
  const request = requestOf()
  const { context, saved } = fake()
  expect(
    await new RecordPrivacyRequest(unitContext, { ...context }).execute({
      ...execution,
      ...request,
      key: "key",
    }),
  ).toEqual({
    id: request.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
  const missing = fake()
  expect(
    failureOf(
      await new RecordPrivacyRequest(unitContext, {
        ...missing.context,
      }).execute({ ...execution, ...request, isRequesterPersonKnown: false, key: "key" }),
    ),
  ).toEqual([NotFoundError, "person_not_found"])
  expect(missing.saved).toEqual([])
})

test("拒否は案を書いた版を記録した人とその時刻で承認を確かめる", async () => {
  const proposed = {
    ...requestOf(),
    status: "in_progress" as const,
    proposal: { status: "refused" as const, non_compliance_reason: "Excessive repeat request" },
  }
  const state = stateOf(proposed)
  const { context, saved } = fake({ state })
  const evidence = submissionEvidence({
    number: 12,
    body: privacyApprovalRules.privacyApprovalPayloadOf(proposed),
  })
  const submission = {
    proposal: {
      ...evidence.submission.proposal,
      procedureKey: "privacy_review",
      createdByAccountId: zAccountId.parse(authorId),
      createdAt: new Date(state.recordedAt),
    },
    decisions: evidence.submission.decisions,
  }
  const refused = nextOf(proposed, {
    status: "refused",
    proposal: null,
    response: {
      summary: "Explained the refusal",
      non_compliance_reason: "Excessive repeat request",
      application_number: 12,
    },
  })
  expect(
    await new RecordPrivacyRequest(unitContext, { ...context }).execute({
      ...execution,
      ...refused,
      submission,
      key: "key",
    }),
  ).toEqual({
    id: proposed.id,
    revision: 2,
  })
  expect(saved).toHaveLength(1)
  const refusals = [
    [new UnavailableError("approval_unavailable"), "privacy_approval_unavailable"],
    [new ConflictError("approval_invalid"), "privacy_approval_invalid"],
    [null, "privacy_approval_invalid"],
  ] as const
  for (const [refusal, code] of refusals) {
    const denied = fake({ state })
    expect(
      await new RecordPrivacyRequest(unitContext, {
        ...denied.context,
      }).execute({ ...execution, ...refused, submission: refusal, key: "key" }),
    ).toMatchObject({ code })
    expect(denied.saved).toEqual([])
  }
})

test("対応済みは本人確認を済ませてからにし、代理人がいれば代理人の確認も求める", async () => {
  const working = {
    ...requestOf(),
    status: "in_progress" as const,
    agent: {
      kind: "legal_representative" as const,
      name: "Sam Example",
      authority_evidence: "family_register" as const,
    },
  }
  const responded = nextOf(working, {
    status: "responded",
    response: { summary: "Sent", non_compliance_reason: null, application_number: null },
  })
  const missing = fake({ state: stateOf(working) })
  expect(
    failureOf(
      await new RecordPrivacyRequest(unitContext, {
        ...missing.context,
      }).execute({ ...execution, ...responded, key: "key" }),
    ),
  ).toEqual([ConflictError, "privacy_identity_unverified"])
  const verified = fake({
    state: stateOf(working, { verification: { requester: "verified", agent: "verified" } }),
  })
  expect(
    await new RecordPrivacyRequest(unitContext, {
      ...verified.context,
    }).execute({ ...execution, ...responded, key: "key" }),
  ).toEqual({
    id: working.id,
    revision: 2,
  })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const request = requestOf()
  const { context, saved } = fake({ replay: { snapshot: request, revision: 1 } })
  expect(
    await new RecordPrivacyRequest(unitContext, { ...context }).execute({
      ...execution,
      ...request,
      key: "key",
    }),
  ).toEqual({
    id: request.id,
    revision: 1,
  })
  expect(
    failureOf(
      await new RecordPrivacyRequest(unitContext, { ...context }).execute({
        ...execution,
        ...request,
        reason: "Other",
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
  expect(saved).toEqual([])
})
