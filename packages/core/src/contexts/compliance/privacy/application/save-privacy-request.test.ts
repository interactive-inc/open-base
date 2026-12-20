import { expect, test } from "vitest"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  savePrivacyRequest,
  type PrivacyRequestPreparation,
} from "@open-base/core/compliance/privacy/application/save-privacy-request"
import {
  authorId,
  guardOf,
  stateOf,
} from "@open-base/core/compliance/privacy/application/application.test-support"
import { privacyApprovalPayloadOf } from "@open-base/core/compliance/privacy/domain/privacy-approval"
import type { PrivacyRequestCommand } from "@open-base/core/compliance/privacy/domain/privacy-command"
import type { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import {
  nextOf,
  now,
  requestOf,
} from "@open-base/core/compliance/privacy/domain/privacy.test-support"
import type { PrivacyRequestState } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"

function fake(
  input: {
    state?: PrivacyRequestState
    replay?: { snapshot: PrivacyRequestCommand; revision: number }
    requester?: "person_not_found"
  } = {},
) {
  const saved: Array<{
    request: PrivacyRequestEntity
    references: readonly D1PreparedStatement[]
  }> = []
  const authorized: Array<[number, string, string]> = []
  const context = {
    requests: {
      load: async () => ({ replay: input.replay ?? null, state: input.state ?? null }),
      save: async (
        request: PrivacyRequestEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ request, references })
        return { id: request.snapshot.id, revision: request.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation: PrivacyRequestPreparation = {
    now,
    decidedByHuman: true,
    checkRequester: async () => input.requester ?? [guardOf("requester")],
    authorize: async (number, author, submittedAt) => {
      authorized.push([number, author, submittedAt])
      const payload = input.state ? privacyApprovalPayloadOf(input.state.request) : null
      return {
        approval: {
          matches: (value: number | undefined, given: object) =>
            value === number && JSON.stringify(given) === JSON.stringify(payload),
        } as unknown as ApprovedSubmission,
        guard: guardOf("approval"),
      }
    },
  }
  return { context, preparation, saved, authorized }
}

test("最初の版は請求者を確かめ、確かめた条件を保存と同じバッチに並べる", async () => {
  const request = requestOf()
  const { context, preparation, saved } = fake()
  expect(await savePrivacyRequest(context, request, "key", preparation)).toEqual({
    id: request.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf("requester")])
  const missing = fake({ requester: "person_not_found" })
  expect(await savePrivacyRequest(missing.context, request, "key", missing.preparation)).toBe(
    "person_not_found",
  )
  expect(missing.saved).toEqual([])
})

test("拒否は案を書いた版を記録した人とその時刻で承認を確かめ、承認の文を同じバッチに並べる", async () => {
  const proposed = {
    ...requestOf(),
    status: "in_progress" as const,
    proposal: { status: "refused" as const, non_compliance_reason: "Excessive repeat request" },
  }
  const state = stateOf(proposed)
  const { context, preparation, saved, authorized } = fake({ state })
  const refused = nextOf(proposed, {
    status: "refused",
    proposal: null,
    response: {
      summary: "Explained the refusal",
      non_compliance_reason: "Excessive repeat request",
      application_number: 12,
    },
  })
  expect(await savePrivacyRequest(context, refused, "key", preparation)).toEqual({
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
  expect(await savePrivacyRequest(missing.context, responded, "key", missing.preparation)).toBe(
    "privacy_identity_unverified",
  )
  const verified = fake({
    state: stateOf(working, { verification: { requester: "verified", agent: "verified" } }),
  })
  expect(
    await savePrivacyRequest(verified.context, responded, "key", verified.preparation),
  ).toEqual({
    id: working.id,
    revision: 2,
  })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const request = requestOf()
  const { context, preparation, saved } = fake({ replay: { snapshot: request, revision: 1 } })
  expect(await savePrivacyRequest(context, request, "key", preparation)).toEqual({
    id: request.id,
    revision: 1,
  })
  expect(
    await savePrivacyRequest(context, { ...request, reason: "Other" }, "key", preparation),
  ).toBe("idempotency_key_reused")
  expect(saved).toEqual([])
})
