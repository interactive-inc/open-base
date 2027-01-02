import { GET as GET_ACCESS } from "@/routes/system.applications.$application.access"
import { createSystemExternalAccessToken } from "@tests/system/create-system-external-access-token.test-support"
import { createSystemIdentityTestKey } from "@tests/system/create-system-identity-test-key.test-support"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { requireIssuedSystemSession } from "@tests/system/require-issued-system-session.test-support"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { handleApiError } from "@/api/error-response/handle-api-error"
import { systemFactory } from "@/api/http/system/system-factory"
import { GET, POST } from "@/routes/system.applications"
import { PATCH } from "@/routes/system.applications.$application"
import { POST as POST_ROLE } from "@/routes/system.roles"
import { PATCH as PATCH_ROLE } from "@/routes/system.roles.$roleId"
import { describe, expect, test } from "vitest"
import { z } from "zod"

// 保存時にDBの現在時刻でも期限を確かめる。セッションと再認証は同じ時点で発行する。
const now = new Date()
const accountId = new AccountIdValue({ value: testAccountId("system-application-actor") }).value
const jwtSecret = "system-session-test-jwt-secret"
const id = "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15"
const otherId = "0d9b6f52-7c1e-4a83-b5f4-2e6a9c3d8b71"
const read = { key: "app:reports:read", description: "読む" }
const publish = { key: "app:reports:publish", description: "公開する" }
const registration = { id, key: "reports", name: "Reports", permissions: [read, publish] }

async function setup(permissionKeys: ReadonlyArray<string>) {
  const fixture = await SystemSessionTestContext.create()
  const at = now.getTime()
  await fixture.database
    .prepare(`INSERT INTO system_accounts
         (id, status, token_version, created_at, updated_at)
       VALUES (?1, 'active', 0, ?2, ?2)`)
    .bind(accountId, at)
    .run()
  const stepUpToken = await seedSystemStepUpGrant(fixture, accountId, now)
  await fixture.database
    .prepare(`INSERT INTO system_identity_bindings
         (id, account_id, provider, subject, created_at, activated_at, revoked_at)
       VALUES ('ac7f571e-ae97-4159-85e1-ba9cf4928de8', ?1, 'password', 'actor@example.com', ?2, ?2, NULL)`)
    .bind(accountId, at)
    .run()
  await fixture.database
    .prepare(`INSERT INTO system_iam_roles
         (id, key, kind, name, description, created_at, updated_at)
       VALUES ('af285551-000d-4320-8ea0-bbfbc6c96a81', 'system:actor', 'managed', 'Actor', NULL, ?1, ?1)`)
    .bind(at)
    .run()
  await fixture.database
    .prepare(`INSERT INTO system_iam_role_permissions (role_id, permission_key)
       SELECT 'af285551-000d-4320-8ea0-bbfbc6c96a81', value FROM json_each(?1)`)
    .bind(JSON.stringify(permissionKeys))
    .run()
  await fixture.database
    .prepare(`INSERT INTO system_role_bindings
         (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
       VALUES ('f16b950f-c6db-4760-8994-95cc8065169d', ?1, 'af285551-000d-4320-8ea0-bbfbc6c96a81', NULL, NULL, ?2, NULL)`)
    .bind(accountId, at)
    .run()

  const sessions = createSystemSessionApplications({
    context: fixture.context,
    jwtSecret,
    sessionTtlMilliseconds: 604_800_000,
  })
  if (sessions instanceof Error) {
    throw sessions
  }
  const issuance = requireIssuedSystemSession(
    await sessions.issue.execute({
      accountId,
      tokenVersion: 0,
      now,
      auditContext: { authorizationJson: null, metadataJson: null },
    }),
  )

  const app = systemFactory
    .createApp()
    .onError(handleApiError)
    .use("*", systemDatabaseMiddleware)
    .use("*", async (context, next) => {
      context.set("now", () => now)
      await next()
    })
    .get("/system/applications", ...GET)
    .get("/system/applications/:application/access", ...GET_ACCESS)
    .post("/system/applications", ...POST)
    .patch("/system/applications/:application", ...PATCH)
    .post("/system/roles", ...POST_ROLE)
    .patch("/system/roles/:roleId", ...PATCH_ROLE)

  const send = async (method: string, path: string, json?: unknown, environment = {}) => {
    const response = await app.request(
      path,
      {
        method,
        headers: {
          authorization: `Bearer ${issuance.accessToken}`,
          "content-type": "application/json",
          "x-system-step-up": stepUpToken,
        },
        body: json === undefined ? undefined : JSON.stringify(json),
      },
      { DB: fixture.context.env.DB, JWT_SECRET: jwtSecret, ...environment },
    )
    const body: unknown = await response.json()
    return { status: response.status, body }
  }

  return { fixture, send, app }
}

describe("System Application HTTP", () => {
  test("登録した権限だけをロールに付けられ、廃止した権限は残るが新しく付けられない", async () => {
    const { fixture, send } = await setup(["system:admin"])
    const role = {
      key: "reports:editor",
      name: "Reports editor",
      description: null,
      permission_keys: [read.key, publish.key],
    }
    const change = {
      name: "Reports",
      permissions: [read],
      expected_revision: 1,
      reason: "公開をやめる",
    }

    expect(await send("POST", "/system/roles", role)).toMatchObject({
      status: 422,
      body: { code: "permission_unregistered" },
    })
    expect(await send("POST", "/system/applications", registration)).toMatchObject({
      status: 201,
      body: { application: { key: "reports", revision: 1 } },
    })
    const created = await send("POST", "/system/roles", role)
    expect(created.status).toBe(201)
    const roleId = z.object({ id: z.string() }).parse(created.body).id

    expect(await send("PATCH", `/system/applications/${id}`, change)).toMatchObject({
      status: 200,
      body: {
        application: {
          revision: 2,
          permissions: [
            { ...publish, retired: true },
            { ...read, retired: false },
          ],
        },
      },
    })
    expect(await send("PATCH", `/system/applications/${id}`, change)).toMatchObject({
      status: 409,
      body: { code: "application_conflict" },
    })

    const kept = await send("PATCH", `/system/roles/${roleId}`, {
      name: "Renamed",
      description: null,
      permission_keys: role.permission_keys,
    })
    expect(kept.status).toBe(200)
    expect(
      await send("POST", "/system/roles", { ...role, key: "reports:publisher" }),
    ).toMatchObject({ status: 422, body: { code: "permission_unregistered" } })

    const audits = await fixture.database
      .prepare(`SELECT action FROM system_audit_events
         WHERE target_type = 'system:application' ORDER BY action`)
      .all<{ action: string }>()
    expect(audits.results.map((row) => row.action)).toEqual([
      "system.application.registered",
      "system.application.updated",
    ])
  })

  test("同じkeyの二重登録、ほかのアプリの権限、無いアプリの変更を断る", async () => {
    const { send } = await setup(["system:admin"])
    expect((await send("POST", "/system/applications", registration)).status).toBe(201)
    expect(
      await send("POST", "/system/applications", { ...registration, id: otherId }),
    ).toMatchObject({ status: 409, body: { code: "application_conflict" } })
    expect(
      await send("POST", "/system/applications", { ...registration, id: otherId, key: "billing" }),
    ).toMatchObject({ status: 400, body: { code: "invalid_application" } })
    expect(
      await send("PATCH", `/system/applications/${otherId}`, {
        name: "Reports",
        permissions: [],
        expected_revision: 1,
        reason: "確認",
      }),
    ).toMatchObject({ status: 404, body: { code: "application_not_found" } })
  })

  test("iam:readとiam:writeだけでは、読めるが登録できない", async () => {
    const { send } = await setup(["iam:read", "iam:write"])
    expect(await send("GET", "/system/applications")).toEqual({
      status: 200,
      body: { applications: [] },
    })
    expect((await send("POST", "/system/applications", registration)).status).toBe(403)
    const changed = await send("PATCH", `/system/applications/${id}`, {
      name: "Reports",
      permissions: [],
      expected_revision: 1,
      reason: "確認",
    })
    expect(changed.status).toBe(403)
  })
})

async function registeredApp(grants = [read.key, publish.key]) {
  const { app, send, fixture } = await setup(["system:admin", ...grants, "app:other:read"])
  const binding = crypto.randomUUID()
  const subject = "registered-operator"
  await fixture.database
    .prepare(
      "INSERT INTO system_identity_bindings(id,account_id,provider,subject,created_at,activated_at,revoked_at) VALUES (?,?,'oidc',?,0,0,NULL)",
    )
    .bind(binding, accountId, subject)
    .run()
  const key = await createSystemIdentityTestKey()
  const access = {
    issuer: "https://reports.example.org",
    audience: "urn:example:reports",
    public_key: JSON.parse(key.jwks).keys[0],
    operations: ["whoami", "permissions:read"],
    identity_binding_ids: [binding],
  }
  const token = (changes: Partial<Parameters<typeof createSystemExternalAccessToken>[0]> = {}) =>
    createSystemExternalAccessToken({
      signingKey: key.signingKey,
      keyId: key.keyId,
      subject,
      now,
      issuer: access.issuer,
      audience: access.audience,
      claims: { client_id: registration.key, scope: "whoami permissions:read" },
      ...changes,
    })
  const request = (value: string, path = "/system/applications/" + id + "/access", env = {}) =>
    app.request(
      path,
      { headers: { authorization: "Bearer " + value } },
      { DB: fixture.context.env.DB, JWT_SECRET: jwtSecret, ...env },
    )
  return { send, fixture, access, binding, request, token }
}

test("登録した発行者が確認した本人と、そのアプリで使える全体権限だけを返す", async () => {
  const { send, fixture, access, request, token, binding } = await registeredApp()
  const signed = await token()
  expect((await request(signed)).status).toBe(401)
  expect((await send("POST", "/system/applications", { ...registration, access })).status).toBe(201)
  const response = await request(signed)
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  expect(await response.json()).toEqual({
    account_id: accountId,
    permission_keys: [publish.key, read.key],
  })
  expect(
    await (
      await request(await token({ claims: { client_id: registration.key, scope: "whoami" } }))
    ).json(),
  ).toEqual({ account_id: accountId })
  expect((await request(signed, "/system/applications")).status).toBe(401)
  const change = { name: "Reports", permissions: [read], reason: "廃止", expected_revision: 1 }
  expect((await send("PATCH", "/system/applications/" + id, change)).status).toBe(200)
  expect(await (await request(signed)).json()).toEqual({
    account_id: accountId,
    permission_keys: [read.key],
  })
  expect(
    (
      await send("PATCH", "/system/applications/" + id, {
        ...change,
        access: { ...access, operations: ["permissions:read"] },
        expected_revision: 2,
      })
    ).status,
  ).toBe(200)
  expect((await request(signed)).status).toBe(401)
  const only = await token({ claims: { client_id: registration.key, scope: "permissions:read" } })
  expect(await (await request(only)).json()).toEqual({ permission_keys: [read.key] })
  await fixture.database
    .prepare("UPDATE system_identity_bindings SET revoked_at=? WHERE id=?")
    .bind(now.getTime(), binding)
    .run()
  expect((await request(only)).status).toBe(401)
})

test("アプリの署名・発行者・宛先・本人・利用範囲と有効期間を照合し、設定を無効にできる", async () => {
  const { send, access, request, token } = await registeredApp()
  for (const invalid of [
    { ...access, issuer: "http://issuer.example.org" },
    { ...access, public_key: { ...access.public_key, d: "invalid" } },
    { ...access, operations: ["system:admin"] },
    { ...access, identity_binding_ids: [] },
  ]) {
    expect(
      (await send("POST", "/system/applications", { ...registration, access: invalid })).status,
    ).toBe(400)
  }
  expect(
    (
      await send(
        "POST",
        "/system/applications",
        { ...registration, access },
        { IDENTITY_ISSUER: access.issuer },
      )
    ).status,
  ).toBe(400)
  expect((await send("POST", "/system/applications", { ...registration, access })).status).toBe(201)
  const key = await createSystemIdentityTestKey()
  const claims = { client_id: registration.key, scope: "whoami" }
  for (const change of [
    { signingKey: key.signingKey },
    { keyId: "other" },
    { subject: "someone-else" },
    { issuer: "https://other.example.org" },
    { audience: "different" },
    { audience: [access.audience, "different"] },
    { typ: "JWT" },
    { expiresInSeconds: 301 },
    { expiresInSeconds: 0 },
    { now: new Date(now.getTime() + 10_000) },
    { claims: { ...claims, client_id: "other" } },
    { claims: { ...claims, scope: "iam:write" } },
    { claims: { ...claims, act: { sub: "other" } } },
  ]) {
    expect((await request(await token(change))).status).toBe(401)
  }
  const signed = await token()
  expect(
    (await request(signed, undefined, { IDENTITY_ACCESS_TOKEN_ISSUER: access.issuer })).status,
  ).toBe(401)
  expect(
    (await request(signed, undefined, { SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE: access.audience }))
      .status,
  ).toBe(401)
  expect((await request(signed, "/system/applications/" + otherId + "/access")).status).toBe(401)
  expect(
    (
      await send("PATCH", "/system/applications/" + id, {
        name: registration.name,
        permissions: registration.permissions,
        access: null,
        expected_revision: 1,
        reason: "接続解除",
      })
    ).status,
  ).toBe(200)
  expect((await request(signed)).status).toBe(401)
})

test("無効な本人の混入をまとめて拒否し、将来のロールは開始前に返さない", async () => {
  const { send, fixture, access, request, token, binding } = await registeredApp([])
  const invalid = { ...access, identity_binding_ids: [binding, crypto.randomUUID()] }
  expect(
    (await send("POST", "/system/applications", { ...registration, access: invalid })).status,
  ).toBe(409)
  expect((await send("POST", "/system/applications", { ...registration, access })).status).toBe(201)
  expect(
    (
      await send("PATCH", "/system/applications/" + id, {
        name: "Reports",
        permissions: [read],
        reason: "更新",
        expected_revision: 1,
        access: invalid,
      })
    ).status,
  ).toBe(409)
  const signed = await token()
  const at = now.getTime()
  for (const [index, permission] of [read.key, publish.key].entries()) {
    const role = crypto.randomUUID()
    await fixture.database
      .prepare(`INSERT INTO system_iam_roles
      (id,key,kind,name,description,created_at,updated_at) VALUES (?,?,'managed','Future',NULL,?3,?3)`)
      .bind(role, "future:role" + index, index === 0 ? at : at + 1)
      .run()
    await fixture.database
      .prepare("INSERT INTO system_iam_role_permissions (role_id,permission_key) VALUES (?,?)")
      .bind(role, permission)
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_role_bindings
      (id,account_id,role_id,resource_type,resource_id,created_at,revoked_at) VALUES (?,?,?,NULL,NULL,?,NULL)`)
      .bind(crypto.randomUUID(), accountId, role, index === 0 ? at + 1 : at)
      .run()
  }
  expect(await (await request(signed)).json()).toEqual({
    account_id: accountId,
    permission_keys: [],
  })
})
