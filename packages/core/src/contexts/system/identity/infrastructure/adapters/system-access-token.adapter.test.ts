import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createUnitContext } from "@open-base/core/lib/database/context.test-support"
import { SystemAccessTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-access-token.adapter"
import { SignJWT } from "jose"
import { describe, expect, test } from "vitest"

const secret = "shared-test-secret"
const now = new Date("2026-01-01T00:00:00.000Z")
const issuedAt = now.getTime() / 1_000
const accountId = new AccountIdValue({ value: "d5858208-e680-4db8-a05d-8bf4f900c24e" }).value
const machineCredentialId = "ad6a0f96-902f-4999-84f6-2b9eb703c2ed"
const adapter = new SystemAccessTokenAdapter(createUnitContext(() => now))

/** 発行と同じ鍵で署名した、中身だけが違うtoken。 */
function sign(
  overrides: Readonly<Record<string, unknown>> = {},
  header: Readonly<{ typ?: string }> = { typ: "at+jwt" },
) {
  return new SignJWT({
    sub: accountId,
    ver: 0,
    purpose: "api-session",
    iss: "urn:system:account",
    aud: "urn:system:api",
    jti: "token-1",
    iat: issuedAt,
    issuedAtMs: now.getTime(),
    exp: issuedAt + 3_600,
    ...overrides,
  })
    .setProtectedHeader({ alg: "HS256", ...header })
    .sign(new TextEncoder().encode(secret))
}

describe("SystemAccessTokenAdapter", () => {
  test("機械credentialの来歴を署名し、web・mobile用途への混入を拒否する", async () => {
    const token = await adapter.issue({
      accountId,
      tokenVersion: 0,
      machineCredentialId,
      secret,
      now,
    })
    if (token instanceof Error) {
      throw token
    }
    expect(await adapter.verify({ token, secret, now })).toMatchObject({ machineCredentialId })

    for (const purpose of ["web-session", "mobile-session"]) {
      expect(
        await adapter.verify({
          token: await sign({ purpose, machineCredentialId }),
          secret,
          now,
        }),
      ).toBeInstanceOf(Error)
    }
  })

  test("機械資格のtokenはsidとの併用を発行でも検証でも拒否する", async () => {
    expect(
      await adapter.verify({ token: await sign({ machineCredentialId }), secret, now }),
    ).not.toBeInstanceOf(Error)
    expect(
      await adapter.verify({
        token: await sign({ machineCredentialId, sid: "operator-family" }),
        secret,
        now,
      }),
    ).toBeInstanceOf(Error)
    expect(
      await adapter.issue({
        accountId,
        tokenVersion: 0,
        machineCredentialId,
        sessionFamilyId: "operator-family",
        secret,
        now,
      }),
    ).toBeInstanceOf(Error)
  })

  test("Accountだけを主体にして固定profileの短命tokenを往復する", async () => {
    const token = await adapter.issue({ accountId, tokenVersion: 7, secret, now })
    if (token instanceof Error) {
      throw token
    }

    const claims = await adapter.verify({ token, secret, now })
    if (claims instanceof Error) {
      throw claims
    }

    expect(String(claims.sub)).toBe("d5858208-e680-4db8-a05d-8bf4f900c24e")
    expect(claims.ver).toBe(7)
    expect(claims.iss).toBe("urn:system:account")
    expect(claims.aud).toBe("urn:system:api")
    expect(claims.purpose).toBe("api-session")
    expect(claims.exp - claims.iat).toBe(3_600)
    expect(claims.jti).toBeTypeOf("string")
    expect(Object.keys(claims).sort()).toEqual(
      ["aud", "exp", "iat", "iss", "issuedAtMs", "jti", "purpose", "sub", "ver"].sort(),
    )
  })

  test("issuer・audience・purpose・最大寿命・型・発行時刻が違うtokenは流用できない", async () => {
    expect(await adapter.verify({ token: await sign(), secret, now })).not.toBeInstanceOf(Error)

    for (const token of [
      await sign({ exp: issuedAt + 7_200 }),
      await sign({ iss: "another-system" }),
      await sign({ aud: "another-api" }),
      await sign({ purpose: "web-session" }),
      await sign({ issuedAtMs: now.getTime() + 1_000 }),
      await sign({ unexpected: true }),
      await sign({}, { typ: "JWT" }),
    ]) {
      expect(await adapter.verify({ token, secret, now })).toBeInstanceOf(Error)
    }
  })

  test("空のsecretと不正な日時をfail closedで拒否する", async () => {
    expect(await adapter.issue({ accountId, tokenVersion: 0, secret: "", now })).toBeInstanceOf(
      Error,
    )
    expect(
      await adapter.issue({ accountId, tokenVersion: 0, secret, now: new Date(Number.NaN) }),
    ).toBeInstanceOf(Error)
    expect(await adapter.verify({ token: await sign(), secret: "", now })).toBeInstanceOf(Error)
  })

  test("共通opaque ID契約の範囲外にあるAccount IDを拒否する", async () => {
    expect(
      await adapter.verify({ token: await sign({ sub: "a".repeat(256) }), secret, now }),
    ).toBeInstanceOf(Error)
  })
})
