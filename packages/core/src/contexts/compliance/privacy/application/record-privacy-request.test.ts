import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { type PrivacyRequestChange } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import type { PrivacyVerificationState } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"
import { expect, test } from "vitest"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { RecordPrivacyRequest } from "@open-base/core/compliance/privacy/application/record-privacy-request"
import {
  authorId,
  guardOf,
  stateOf,
} from "@open-base/core/compliance/privacy/test/application.test-support"
import { privacyApprovalRules } from "@open-base/core/compliance/privacy/lib/privacy-approval-rules"
import type { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import {
  nextOf,
  now,
  requestOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

type PrivacyRequestState = Readonly<{
  request: PrivacyRequestChange
  revision: number
  recordedAt: string
  actorAccountId: string
  verification: PrivacyVerificationState
}>

function fake(
  input: {
    state?: PrivacyRequestState
    replay?: { snapshot: PrivacyRequestChange; revision: number }
    requester?: NotFoundError
  } = {},
) {
  const saved: Array<{
    request: PrivacyRequestEntity
    references: readonly object[]
  }> = []
  const authorized: Array<[number, string, string]> = []
  const context = {
    requestsRepository: repositoryFake(PrivacyRequestRepository, {
      load: async () => ({ replay: input.replay ?? null, state: input.state ?? null }),
      save: async (request: PrivacyRequestEntity, _key: string, references: readonly object[]) => {
        saved.push({ request, references })
        return { id: request.id, revision: request.baseRevision + 1 }
      },
    }),
  }
  const dependencies = {
    now,
    decidedByHuman: true,
    checkRequester: async () => input.requester ?? [guardOf("requester")],
    authorize: async (number: number, author: string, submittedAt: string) => {
      authorized.push([number, author, submittedAt])
      const payload = input.state
        ? privacyApprovalRules.privacyApprovalPayloadOf(input.state.request)
        : null
      return {
        approval: {
          matches: (value: number | undefined, given: object) =>
            value === number && JSON.stringify(given) === JSON.stringify(payload),
        } as unknown as ApprovedSubmission,
        guard: guardOf("approval"),
      }
    },
  }
  return { context, dependencies, saved, authorized }
}

test("最初の版は請求者を確かめ、確かめた条件を保存と同じバッチに並べる", async () => {
  const request = requestOf()
  const { context, dependencies, saved } = fake()
  expect(
    await new RecordPrivacyRequest(unitContext, { ...context, ...dependencies }).execute({
      ...request,
      key: "key",
    }),
  ).toEqual({
    id: request.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf("requester")])
  const missing = fake({ requester: new NotFoundError("person_not_found") })
  expect(
    failureOf(
      await new RecordPrivacyRequest(unitContext, {
        ...missing.context,
        ...missing.dependencies,
      }).execute({ ...request, key: "key" }),
    ),
  ).toEqual([NotFoundError, "person_not_found"])
  expect(missing.saved).toEqual([])
})

test("拒否は案を書いた版を記録した人とその時刻で承認を確かめ、承認の文を同じバッチに並べる", async () => {
  const proposed = {
    ...requestOf(),
    status: "in_progress" as const,
    proposal: { status: "refused" as const, non_compliance_reason: "Excessive repeat request" },
  }
  const state = stateOf(proposed)
  const { context, dependencies, saved, authorized } = fake({ state })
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
    await new RecordPrivacyRequest(unitContext, { ...context, ...dependencies }).execute({
      ...refused,
      key: "key",
    }),
  ).toEqual({
    id: proposed.id,
    revision: 2,
  })
  expect(authorized).toEqual([[12, authorId, state.recordedAt]])
  expect(saved[0]?.references).toEqual([guardOf("approval")])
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
        ...missing.dependencies,
      }).execute({ ...responded, key: "key" }),
    ),
  ).toEqual([ConflictError, "privacy_identity_unverified"])
  const verified = fake({
    state: stateOf(working, { verification: { requester: "verified", agent: "verified" } }),
  })
  expect(
    await new RecordPrivacyRequest(unitContext, {
      ...verified.context,
      ...verified.dependencies,
    }).execute({ ...responded, key: "key" }),
  ).toEqual({
    id: working.id,
    revision: 2,
  })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const request = requestOf()
  const { context, dependencies, saved } = fake({ replay: { snapshot: request, revision: 1 } })
  expect(
    await new RecordPrivacyRequest(unitContext, { ...context, ...dependencies }).execute({
      ...request,
      key: "key",
    }),
  ).toEqual({
    id: request.id,
    revision: 1,
  })
  expect(
    failureOf(
      await new RecordPrivacyRequest(unitContext, { ...context, ...dependencies }).execute({
        ...request,
        reason: "Other",
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
  expect(saved).toEqual([])
})
