import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import { privacyApprovalRules } from "@open-base/core/compliance/privacy/lib/privacy-approval-rules"
import {
  nextOf,
  now,
  requestOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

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
  expect(PrivacyRequestEntity.change(null, request, context)).toBeInstanceOf(PrivacyRequestEntity)
  expect(
    failureOf(PrivacyRequestEntity.change(null, { ...request, status: "in_progress" }, context)),
  ).toEqual([ConflictError, "privacy_status_invalid"])
  expect(
    failureOf(
      PrivacyRequestEntity.change(
        null,
        { ...request, received_at: "2027-04-11T00:00:00.000Z" },
        context,
      ),
    ),
  ).toEqual([ConflictError, "privacy_received_in_future"])
  for (const change of [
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
    expect(
      failureOf(PrivacyRequestEntity.change(request, nextOf(request, change), context)),
    ).toEqual([ConflictError, "privacy_content_fixed"])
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
  expect(PrivacyRequestEntity.change(working, responded, context)).toBeInstanceOf(
    PrivacyRequestEntity,
  )
  expect(
    failureOf(PrivacyRequestEntity.change(working, responded, { ...context, verified: false })),
  ).toEqual([ConflictError, "privacy_identity_unverified"])
  expect(
    failureOf(
      PrivacyRequestEntity.change(working, responded, { ...context, decidedByHuman: false }),
    ),
  ).toEqual([ForbiddenError, "privacy_human_decision_required"])
  const received = requestOf()
  expect(
    failureOf(
      PrivacyRequestEntity.change(
        received,
        nextOf(received, { status: responded.status, response: responded.response }),
        context,
      ),
    ),
  ).toEqual([ConflictError, "privacy_transition_invalid"])
  expect(
    failureOf(
      PrivacyRequestEntity.change(working, nextOf(working, { status: "responded" }), context),
    ),
  ).toEqual([ConflictError, "privacy_response_invalid"])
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
  const approval = approvalOf(7, privacyApprovalRules.privacyApprovalPayloadOf(proposed)!)
  expect(
    PrivacyRequestEntity.change(proposed, refused, { ...context, verified: false, approval }),
  ).toBeInstanceOf(PrivacyRequestEntity)
  expect(failureOf(PrivacyRequestEntity.change(proposed, refused, context))).toEqual([
    ConflictError,
    "privacy_approval_invalid",
  ])
  expect(
    failureOf(
      PrivacyRequestEntity.change(proposed, refused, { ...context, approval: approvalOf(8, {}) }),
    ),
  ).toEqual([ConflictError, "privacy_approval_invalid"])
  const other = nextOf(proposed, {
    status: "refused",
    proposal: null,
    response: { summary: "Told", non_compliance_reason: "Other", application_number: 7 },
  })
  expect(failureOf(PrivacyRequestEntity.change(proposed, other, { ...context, approval }))).toEqual(
    [ConflictError, "privacy_proposal_mismatch"],
  )
  const plain = { ...proposed, proposal: null }
  expect(
    failureOf(PrivacyRequestEntity.change(plain, nextOf(plain, refused), { ...context, approval })),
  ).toEqual([ConflictError, "privacy_proposal_mismatch"])
})

test("終えた請求には版を足さず、案は終えていない版にだけ書く", () => {
  const withdrawn = { ...requestOf(), status: "withdrawn" as const }
  expect(failureOf(PrivacyRequestEntity.change(withdrawn, nextOf(withdrawn, {}), context))).toEqual(
    [ConflictError, "privacy_transition_invalid"],
  )
  const request = requestOf()
  expect(
    failureOf(
      PrivacyRequestEntity.change(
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
