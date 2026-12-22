import { ConflictError } from "@open-base/core/lib/errors"
import { failureOf } from "@open-base/core/compliance/privacy/test/privacy.test-support"
import { expect, test } from "vitest"
import { PrivacyActionService } from "@open-base/core/compliance/privacy/domain/services/privacy-action.service"
import { IsIdentityVerifiedService } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"

const isIdentityVerifiedService = new IsIdentityVerifiedService()
const privacyActionService = new PrivacyActionService()

test("対応は本人確認を済ませた終えていない請求に、種類に合うものだけを記録する", () => {
  const open = { kind: "disclosure" as const, status: "in_progress" as const, verified: true }
  expect(
    privacyActionService.checkPrivacyAction(open, { kind: "disclosure", sources: ["inquiry"] }),
  ).toBeNull()
  expect(
    failureOf(
      privacyActionService.checkPrivacyAction(
        { ...open, verified: false },
        { kind: "disclosure", sources: ["inquiry"] },
      ),
    ),
  ).toEqual([ConflictError, "privacy_identity_unverified"])
  expect(
    failureOf(
      privacyActionService.checkPrivacyAction(
        { ...open, status: "responded" },
        { kind: "correction" },
      ),
    ),
  ).toEqual([ConflictError, "privacy_request_closed"])
  expect(failureOf(privacyActionService.checkPrivacyAction(open, { kind: "correction" }))).toEqual([
    ConflictError,
    "privacy_action_kind_mismatch",
  ])
  const records = { ...open, kind: "provision_record_disclosure" as const }
  expect(
    privacyActionService.checkPrivacyAction(records, {
      kind: "disclosure",
      sources: ["provision"],
    }),
  ).toBeNull()
  expect(
    failureOf(
      privacyActionService.checkPrivacyAction(records, {
        kind: "disclosure",
        sources: ["inquiry"],
      }),
    ),
  ).toEqual([ConflictError, "privacy_action_kind_mismatch"])
  const stop = { ...open, kind: "third_party_stop" as const }
  expect(
    privacyActionService.checkPrivacyAction(stop, {
      kind: "suspension",
      scope: "third_party_provision",
    }),
  ).toBeNull()
  expect(
    failureOf(privacyActionService.checkPrivacyAction(stop, { kind: "suspension", scope: "use" })),
  ).toEqual([ConflictError, "privacy_action_kind_mismatch"])
  const erasure = { ...open, kind: "erasure" as const }
  expect(privacyActionService.checkPrivacyAction(erasure, { kind: "erasure" })).toBeNull()
  expect(
    privacyActionService.checkPrivacyAction(erasure, { kind: "suspension", scope: "use" }),
  ).toBeNull()
})

test("本人確認は請求者と、代理人がいれば代理人の最後の確認が確認済みのときに済む", () => {
  expect(
    isIdentityVerifiedService.isIdentityVerified({ requester: "verified", agent: null }, false),
  ).toBe(true)
  expect(
    isIdentityVerifiedService.isIdentityVerified({ requester: "verified", agent: null }, true),
  ).toBe(false)
  expect(
    isIdentityVerifiedService.isIdentityVerified({ requester: "failed", agent: "verified" }, true),
  ).toBe(false)
  expect(
    isIdentityVerifiedService.isIdentityVerified(
      { requester: "verified", agent: "verified" },
      true,
    ),
  ).toBe(true)
  expect(
    isIdentityVerifiedService.isIdentityVerified({ requester: null, agent: null }, false),
  ).toBe(false)
})
