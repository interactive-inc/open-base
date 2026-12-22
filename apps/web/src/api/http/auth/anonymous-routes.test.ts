import { expect, test } from "vitest"
import { isAnonymousApiPath } from "@/api/http/auth/anonymous-routes"
import { withoutCredentials } from "@/api/http/auth/without-credentials"

test("通報と相談の受け付けと確認の経路だけを、資格情報を結び付けない経路とする", () => {
  expect(isAnonymousApiPath("/compliance/whistleblowing-submissions")).toBe(true)
  expect(isAnonymousApiPath("/compliance/whistleblowing-follow-ups/")).toBe(true)
  expect(isAnonymousApiPath("/compliance/whistleblowing-reports")).toBe(false)
  expect(isAnonymousApiPath("/compliance/whistleblowing-submissions/extra")).toBe(false)
})

test("資格情報と送り手を結び付けうるヘッダーを外し、本文と他のヘッダーは残す", async () => {
  const request = new Request("https://base.localhost/api/compliance/whistleblowing-submissions", {
    method: "POST",
    headers: {
      authorization: "Bearer token",
      cookie: "session=value",
      "x-system-step-up": "a".repeat(64),
      "x-request-id": "external",
      "x-open-base-client": "cli",
      "cf-access-jwt-assertion": "assertion",
      "content-type": "application/json",
      "idempotency-key": "8f14e45f-ceea-4e7a-9b2b-0c1d2e3f4a5b",
    },
    body: "{}",
  })
  const stripped = withoutCredentials(request)
  for (const name of [
    "authorization",
    "cookie",
    "x-system-step-up",
    "x-request-id",
    "x-open-base-client",
    "cf-access-jwt-assertion",
  ]) {
    expect(stripped.headers.get(name)).toBeNull()
  }
  expect(stripped.headers.get("idempotency-key")).toBe("8f14e45f-ceea-4e7a-9b2b-0c1d2e3f4a5b")
  expect(await stripped.text()).toBe("{}")
})
