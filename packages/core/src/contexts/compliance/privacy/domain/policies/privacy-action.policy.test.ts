import { expect, test } from "vitest"
import { checkPrivacyAction } from "@open-base/core/compliance/privacy/domain/policies/privacy-action.policy"
import { isIdentityVerified } from "@open-base/core/compliance/privacy/domain/policies/is-identity-verified.policy"

test("対応は本人確認を済ませた終えていない請求に、種類に合うものだけを記録する", () => {
  const open = { kind: "disclosure" as const, status: "in_progress" as const, verified: true }
  expect(checkPrivacyAction(open, { kind: "disclosure", sources: ["inquiry"] })).toBeNull()
  expect(
    checkPrivacyAction({ ...open, verified: false }, { kind: "disclosure", sources: ["inquiry"] }),
  ).toBe("privacy_identity_unverified")
  expect(checkPrivacyAction({ ...open, status: "responded" }, { kind: "correction" })).toBe(
    "privacy_request_closed",
  )
  expect(checkPrivacyAction(open, { kind: "correction" })).toBe("privacy_action_kind_mismatch")
  const records = { ...open, kind: "provision_record_disclosure" as const }
  expect(checkPrivacyAction(records, { kind: "disclosure", sources: ["provision"] })).toBeNull()
  expect(checkPrivacyAction(records, { kind: "disclosure", sources: ["inquiry"] })).toBe(
    "privacy_action_kind_mismatch",
  )
  const stop = { ...open, kind: "third_party_stop" as const }
  expect(
    checkPrivacyAction(stop, { kind: "suspension", scope: "third_party_provision" }),
  ).toBeNull()
  expect(checkPrivacyAction(stop, { kind: "suspension", scope: "use" })).toBe(
    "privacy_action_kind_mismatch",
  )
  const erasure = { ...open, kind: "erasure" as const }
  expect(checkPrivacyAction(erasure, { kind: "erasure" })).toBeNull()
  expect(checkPrivacyAction(erasure, { kind: "suspension", scope: "use" })).toBeNull()
})

test("本人確認は請求者と、代理人がいれば代理人の最後の確認が確認済みのときに済む", () => {
  expect(isIdentityVerified({ requester: "verified", agent: null }, false)).toBe(true)
  expect(isIdentityVerified({ requester: "verified", agent: null }, true)).toBe(false)
  expect(isIdentityVerified({ requester: "failed", agent: "verified" }, true)).toBe(false)
  expect(isIdentityVerified({ requester: "verified", agent: "verified" }, true)).toBe(true)
  expect(isIdentityVerified({ requester: null, agent: null }, false)).toBe(false)
})
