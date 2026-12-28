import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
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

const now = new Date("2026-01-01T00:00:00.000Z")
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
      now: new Date(),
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
    .post("/system/applications", ...POST)
    .patch("/system/applications/:application", ...PATCH)
    .post("/system/roles", ...POST_ROLE)
    .patch("/system/roles/:roleId", ...PATCH_ROLE)

  const send = async (method: string, path: string, json?: unknown) => {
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
      { DB: fixture.context.env.DB, JWT_SECRET: jwtSecret },
    )
    const body: unknown = await response.json()
    return { status: response.status, body }
  }

  return { fixture, send }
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
