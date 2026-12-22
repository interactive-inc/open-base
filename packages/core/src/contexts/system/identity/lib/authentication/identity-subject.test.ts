import { expect, test } from "vitest"
import { restoreIdentitySubject } from "@open-base/core/system/identity/lib/authentication/identity-subject"

test("外部発行者の識別子は大文字小文字を維持する", () => {
  expect(restoreIdentitySubject("Subject-A", "issuer")).toBe("Subject-A")
  expect(restoreIdentitySubject("", "issuer")).toBeInstanceOf(Error)
})
