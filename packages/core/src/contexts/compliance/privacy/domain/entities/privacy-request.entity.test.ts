import { PrivacyRequestValue } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import {
  failureOf,
  nextOf,
  now,
  requestOf,
  savedRequestOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

type Fields = ReturnType<typeof requestOf>
type ChangeContext = { now: Date } & Parameters<PrivacyRequestEntity["change"]>[1]

/** 前の版があれば続きの版を、無ければ最初の版を作る。 */
function change(previous: Fields | null, input: Fields, given: ChangeContext) {
  const command = new PrivacyRequestValue(input)
  return previous
    ? savedRequestOf(previous).change(command, given)
    : PrivacyRequestEntity.open(command, given)
}

const context = { now, verified: true, decidedByHuman: true, approval: null }

/** 決めた番号と本文にだけ一致する承認の代わり。 */
function approvalOf(number: number, payload: object) {
  return {
    matches: (value: number | undefined, given: object) =>
      value === number && JSON.stringify(given) === JSON.stringify(payload),
  } as unknown as ApprovedSubmission
}

test("最初の版は受付で、受け付けた日時を今より後にせず、種類と請求者と代理人は変えない", () => {
  const request = requestOf()
  expect(change(null, request, context)).toBeInstanceOf(PrivacyRequestEntity)
  expect(failureOf(change(null, { ...request, status: "in_progress" }, context))).toEqual([
    ConflictError,
    "privacy_status_invalid",
  ])
  expect(
    failureOf(change(null, { ...request, received_at: "2027-04-11T00:00:00.000Z" }, context)),
  ).toEqual([ConflictError, "privacy_received_in_future"])
  for (const changed of [
    { kind: "erasure" as const },
    { requester: { type: "unknown" as const, name: "Alex", contact: null } },
    {
      agent: {
        kind: "legal_representative" as const,
        name: "Sam Example",
        authority_evidence: "family_register" as const,
      },
    },
  ]) {
    expect(failureOf(change(request, nextOf(request, changed), context))).toEqual([
      ConflictError,
      "privacy_content_fixed",
    ])
  }
})

test("対応済みは対応中から、人が本人確認を済ませてから記録する", () => {
  const working = { ...requestOf(), status: "in_progress" as const }
  const responded = nextOf(working, {
    status: "responded",
    response: {
      summary: "Sent the records",
      non_compliance_reason: null,
      application_number: null,
    },
  })
  expect(change(working, responded, context)).toBeInstanceOf(PrivacyRequestEntity)
  expect(failureOf(change(working, responded, { ...context, verified: false }))).toEqual([
    ConflictError,
    "privacy_identity_unverified",
  ])
  expect(failureOf(change(working, responded, { ...context, decidedByHuman: false }))).toEqual([
    ForbiddenError,
    "privacy_human_decision_required",
  ])
  const received = requestOf()
  expect(
    failureOf(
      change(
        received,
        nextOf(received, { status: responded.status, response: responded.response }),
        context,
      ),
    ),
  ).toEqual([ConflictError, "privacy_transition_invalid"])
  expect(failureOf(change(working, nextOf(working, { status: "responded" }), context))).toEqual([
    ConflictError,
    "privacy_response_invalid",
  ])
})

test("拒否は前の版の案と同じ理由で、その版の承認を付けたときだけ記録する", () => {
  const proposed = {
    ...requestOf(),
    status: "verifying" as const,
    proposal: { status: "refused" as const, non_compliance_reason: "Identity not confirmed" },
  }
  const refused = nextOf(proposed, {
    status: "refused",
    proposal: null,
    response: {
      summary: "Told the requester",
      non_compliance_reason: "Identity not confirmed",
      application_number: 7,
    },
  })
  const approval = approvalOf(7, savedRequestOf(proposed).approvalPayload!)
  expect(change(proposed, refused, { ...context, verified: false, approval })).toBeInstanceOf(
    PrivacyRequestEntity,
  )
  expect(failureOf(change(proposed, refused, context))).toEqual([
    ConflictError,
    "privacy_approval_invalid",
  ])
  expect(failureOf(change(proposed, refused, { ...context, approval: approvalOf(8, {}) }))).toEqual(
    [ConflictError, "privacy_approval_invalid"],
  )
  const other = nextOf(proposed, {
    status: "refused",
    proposal: null,
    response: { summary: "Told", non_compliance_reason: "Other", application_number: 7 },
  })
  expect(failureOf(change(proposed, other, { ...context, approval }))).toEqual([
    ConflictError,
    "privacy_proposal_mismatch",
  ])
  const plain = { ...proposed, proposal: null }
  expect(failureOf(change(plain, nextOf(plain, refused), { ...context, approval }))).toEqual([
    ConflictError,
    "privacy_proposal_mismatch",
  ])
})

test("終えた請求には版を足さず、案は終えていない版にだけ書く", () => {
  const withdrawn = { ...requestOf(), status: "withdrawn" as const }
  expect(failureOf(change(withdrawn, nextOf(withdrawn, {}), context))).toEqual([
    ConflictError,
    "privacy_transition_invalid",
  ])
  const request = requestOf()
  expect(
    failureOf(
      change(
        request,
        nextOf(request, {
          status: "withdrawn",
          proposal: { status: "refused", non_compliance_reason: "No" },
        }),
        context,
      ),
    ),
  ).toEqual([ConflictError, "privacy_proposal_invalid"])
})

test("対応済みと一部の対応は対応中からだけ進め、終えた請求からは進めない", () => {
  expect(savedRequestOf(requestOf({ status: "received" })).canMoveTo("verifying")).toBe(true)
  expect(savedRequestOf(requestOf({ status: "received" })).canMoveTo("responded")).toBe(false)
  expect(savedRequestOf(requestOf({ status: "verifying" })).canMoveTo("partially_responded")).toBe(
    false,
  )
  expect(savedRequestOf(requestOf({ status: "in_progress" })).canMoveTo("responded")).toBe(true)
  expect(savedRequestOf(requestOf({ status: "received" })).canMoveTo("refused")).toBe(true)
  expect(savedRequestOf(requestOf({ status: "in_progress" })).canMoveTo("in_progress")).toBe(true)
  for (const final of ["responded", "partially_responded", "refused", "withdrawn"] as const) {
    expect(savedRequestOf(requestOf({ status: final })).canMoveTo(final)).toBe(false)
    expect(savedRequestOf(requestOf({ status: final })).canMoveTo("in_progress")).toBe(false)
  }
})

/** 種類、状態、本人確認を決めた請求に、対応を記録できるかを確かめる。 */
function checkAction(
  given: Pick<Fields, "kind" | "status"> & { verified: boolean },
  action: Parameters<PrivacyRequestEntity["checkAction"]>[0],
) {
  const request = savedRequestOf(requestOf({ kind: given.kind, status: given.status }))
  return request.checkAction(action, given.verified)
}

test("対応は本人確認を済ませた終えていない請求に、種類に合うものだけを記録する", () => {
  const open = { kind: "disclosure" as const, status: "in_progress" as const, verified: true }
  expect(checkAction(open, { kind: "disclosure", sources: ["inquiry"] })).toBeNull()
  expect(
    failureOf(
      checkAction({ ...open, verified: false }, { kind: "disclosure", sources: ["inquiry"] }),
    ),
  ).toEqual([ConflictError, "privacy_identity_unverified"])
  expect(failureOf(checkAction({ ...open, status: "responded" }, { kind: "correction" }))).toEqual([
    ConflictError,
    "privacy_request_closed",
  ])
  expect(failureOf(checkAction(open, { kind: "correction" }))).toEqual([
    ConflictError,
    "privacy_action_kind_mismatch",
  ])
  const records = { ...open, kind: "provision_record_disclosure" as const }
  expect(
    checkAction(records, {
      kind: "disclosure",
      sources: ["provision"],
    }),
  ).toBeNull()
  expect(
    failureOf(
      checkAction(records, {
        kind: "disclosure",
        sources: ["inquiry"],
      }),
    ),
  ).toEqual([ConflictError, "privacy_action_kind_mismatch"])
  const stop = { ...open, kind: "third_party_stop" as const }
  expect(
    checkAction(stop, {
      kind: "suspension",
      scope: "third_party_provision",
    }),
  ).toBeNull()
  expect(failureOf(checkAction(stop, { kind: "suspension", scope: "use" }))).toEqual([
    ConflictError,
    "privacy_action_kind_mismatch",
  ])
  const erasure = { ...open, kind: "erasure" as const }
  expect(checkAction(erasure, { kind: "erasure" })).toBeNull()
  expect(checkAction(erasure, { kind: "suspension", scope: "use" })).toBeNull()
})

function isVerified(
  verification: Parameters<PrivacyRequestEntity["isVerifiedBy"]>[0],
  hasAgent: boolean,
) {
  const agent = {
    kind: "legal_representative" as const,
    name: "Sam Example",
    authority_evidence: "family_register" as const,
  }
  return savedRequestOf(requestOf({ agent: hasAgent ? agent : null })).isVerifiedBy(verification)
}

test("本人確認は請求者と、代理人がいれば代理人の最後の確認が確認済みのときに済む", () => {
  expect(isVerified({ requester: "verified", agent: null }, false)).toBe(true)
  expect(isVerified({ requester: "verified", agent: null }, true)).toBe(false)
  expect(isVerified({ requester: "failed", agent: "verified" }, true)).toBe(false)
  expect(isVerified({ requester: "verified", agent: "verified" }, true)).toBe(true)
  expect(isVerified({ requester: null, agent: null }, false)).toBe(false)
})
