import { VerifyExternalAccessTokenAdapter } from "@open-base/core/access/identity/infrastructure/adapters/verify-external-access-token.adapter"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ResolveBearerAccount } from "@open-base/core/access/identity/interface/queries/resolve-bearer-account"
import { createSystemExternalAccessToken } from "@tests/system/create-system-external-access-token.test-support"
import {
  createSystemIdentityTestKey,
  type SystemIdentityTestKey,
} from "@tests/system/create-system-identity-test-key.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { beforeAll, describe, expect, test } from "vitest"

const issuer = "https://identity.example.com"
const apiAudience = "https://api.example.com"
const serviceBindingAudience = "urn:example:service-binding"
const accountId = "4f810255-55d5-43c8-b43f-2df5e7bf5a3c"
const profileClaims = { email: "you@example.com", email_verified: true, name: "Example User" }

let database: D1Database
let key: SystemIdentityTestKey

beforeAll(async () => {
  database = await createLocalD1Database()
  key = await createSystemIdentityTestKey("bearer-test-key")
  await execSql(
    database,
    `
    INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
      VALUES ('${accountId}', 'active', 0, 0, 0);
    INSERT INTO system_identity_bindings
      (id, account_id, provider, subject, created_at, activated_at, revoked_at)
      VALUES ('b5d0c0c1-3f7e-4d8e-9a54-0c5c1f0e2a01', '${accountId}', 'oidc', 'subject-active', 0, 0, NULL);
  `,
  )
})

function resolve(
  input: Readonly<{ token: string; now: Date }>,
  overrides: Readonly<Record<string, string | undefined>> = {},
) {
  const env = {
    DB: database,
    IDENTITY_ACCESS_TOKEN_ISSUER: issuer,
    IDENTITY_ACCESS_TOKEN_AUDIENCE: apiAudience,
    SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE: serviceBindingAudience,
    IDENTITY_JWKS: key.jwks,
    ...overrides,
  }
  return new ResolveBearerAccount(createContext(database)).resolve({ env }, input)
}

function tokenOf(audience: string | ReadonlyArray<string>, now: Date): Promise<string> {
  return createSystemExternalAccessToken({
    signingKey: key.signingKey,
    keyId: key.keyId,
    now,
    subject: "subject-active",
    issuer,
    audience,
    claims: profileClaims,
  })
}

describe("ResolveBearerAccount with external access tokens", () => {
  test("HTTP APIのaudを持つtokenは、RPC入口のaudの有無にかかわらず受理する", async () => {
    const now = new Date()
    const token = await tokenOf(apiAudience, now)

    for (const overrides of [{}, { SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE: undefined }]) {
      expect(await resolve({ token, now }, overrides)).toMatchObject({
        kind: "accepted",
        accountId,
      })
    }
  })

  test("RPC入口のaudを持つtokenはHTTP APIで拒否する", async () => {
    const now = new Date()

    for (const audience of [
      serviceBindingAudience,
      [apiAudience, serviceBindingAudience],
      [serviceBindingAudience, apiAudience],
    ]) {
      const token = await tokenOf(audience, now)
      expect(await resolve({ token, now })).toEqual({
        kind: "rejected",
        reason: "invalid token",
      })
    }
  })

  test("二つの入口のaudが同じ設定なら、HTTP APIでも外部access tokenを拒否する", async () => {
    const now = new Date()
    const token = await tokenOf(apiAudience, now)

    expect(
      await resolve({ token, now }, { SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE: apiAudience }),
    ).toEqual({ kind: "rejected", reason: "invalid token" })
  })
})

test("外部の主体の検証と登録の有無を分け、主体と有効期間だけを渡す", async () => {
  const now = new Date(1700000000000)
  const verifier = new VerifyExternalAccessTokenAdapter(createContext(database))
  const env = {
    IDENTITY_ACCESS_TOKEN_ISSUER: issuer,
    IDENTITY_ACCESS_TOKEN_AUDIENCE: apiAudience,
    SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE: serviceBindingAudience,
    IDENTITY_JWKS: key.jwks,
  }
  const subject = "Unregistered-Subject"
  const source = { signingKey: key.signingKey, keyId: key.keyId, issuer, now, subject }
  const expected = {
    kind: "verified",
    subject,
    issuedAtMs: now.getTime(),
    expiresAtMs: now.getTime() + 300000,
  }
  const api = { env, purpose: "api" as const }
  const rpc = { env, purpose: "service_binding" as const }
  const token = await createSystemExternalAccessToken({
    ...source,
    audience: apiAudience,
    claims: profileClaims,
  })
  expect(VerifyExternalAccessTokenAdapter.recognizes(token)).toBe(true)
  expect(await verifier.verify(api, { token, now })).toEqual(expected)
  expect(await resolve({ token, now })).toEqual({ kind: "rejected", reason: "invalid token" })
  expect(await verifier.verify(rpc, { token, now })).toEqual({ kind: "rejected" })
  const service = await createSystemExternalAccessToken({
    ...source,
    audience: serviceBindingAudience,
  })
  expect(await verifier.verify(rpc, { token: service, now })).toEqual(expected)
  for (const override of [
    { claims: { act: { sub: subject } } },
    { claims: { scope: undefined } },
    { audience: [serviceBindingAudience, apiAudience] },
    { audience: [serviceBindingAudience, "other"] },
    { expiresInSeconds: 0 },
    { subject: "x".repeat(256) },
    { subject: "line\nbreak" },
    { typ: "AT+JWT" },
  ]) {
    const other = await createSystemExternalAccessToken({
      ...source,
      audience: serviceBindingAudience,
      ...override,
    })
    expect(await verifier.verify(rpc, { token: other, now })).toEqual({ kind: "rejected" })
  }
  expect(await verifier.verify(api, { token, now: new Date(now.getTime() + 305000) })).toEqual({
    kind: "rejected",
  })
  expect(
    await verifier.verify(
      { ...rpc, env: { ...env, IDENTITY_AUDIENCE: serviceBindingAudience } },
      { token: service, now },
    ),
  ).toEqual({ kind: "rejected" })
  expect(
    await verifier.verify({ ...rpc, env: { ...env, IDENTITY_JWKS: "{" } }, { token: service, now }),
  ).toEqual({ kind: "unavailable" })
  expect(VerifyExternalAccessTokenAdapter.recognizes("opaque")).toBe(false)
  expect(VerifyExternalAccessTokenAdapter.failure("api", new TypeError())).toEqual({
    kind: "rejected",
  })
  expect(VerifyExternalAccessTokenAdapter.failure("service_binding", new TypeError())).toEqual({
    kind: "unavailable",
  })
})
