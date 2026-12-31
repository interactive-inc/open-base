import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { captureMethod } from "@tests/capture-method"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { requireIssuedSystemSession } from "@tests/system/require-issued-system-session.test-support"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { systemFactory } from "@/api/http/system/system-factory"
import { SystemAccountCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-account-catalog.repository"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { GET as GET_ONE, PATCH } from "@/routes/system.accounts.$accountId"
import { GET as GET_MANY, POST } from "@/routes/system.accounts"
import { describe, expect, vi, test } from "vitest"
import { hc } from "hono/client"

const now = new Date()
const rootAccountId = new AccountIdValue({ value: testAccountId("system-root-account") }).value
const delegatedAdministratorAccountId = new AccountIdValue({
  value: testAccountId("delegated-administrator-account"),
}).value
const scopedPrivilegedAccountId = new AccountIdValue({
  value: testAccountId("scoped-privileged-account"),
}).value

describe("System AccountEntity HTTP", () => {
  test("AccountEntity作成・一覧・詳細・失効と自己停止拒否をSystemだけで完結する", async () => {
    const fixture = await SystemSessionTestContext.create()
    await fixture.database
      .prepare(`INSERT INTO system_accounts
           (id, status, token_version, created_at, updated_at)
         VALUES (?1, 'active', 0, ?2, ?2)`)
      .bind(rootAccountId, now.getTime())
      .run()
    const rootStepUpToken = await seedSystemStepUpGrant(fixture, rootAccountId, now)
    await fixture.database
      .prepare(`INSERT INTO system_identity_bindings
           (id, account_id, provider, subject, created_at, activated_at, revoked_at)
         VALUES ('ac7f571e-ae97-4159-85e1-ba9cf4928de8', ?1, 'password', 'root@example.com', ?2, ?2, NULL)`)
      .bind(rootAccountId, now.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_roles
           (id, key, kind, name, created_at, updated_at)
         VALUES ('af285551-000d-4320-8ea0-bbfbc6c96a81', 'system:root', 'managed', 'System root', ?1, ?1)`)
      .bind(now.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_role_permissions (role_id, permission_key)
         VALUES ('af285551-000d-4320-8ea0-bbfbc6c96a81', 'iam:read'),
                ('af285551-000d-4320-8ea0-bbfbc6c96a81', 'iam:write'),
                ('af285551-000d-4320-8ea0-bbfbc6c96a81', 'system:admin')`)
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_role_bindings
           (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
         VALUES ('f16b950f-c6db-4760-8994-95cc8065169d', ?1, 'af285551-000d-4320-8ea0-bbfbc6c96a81', NULL, NULL, ?2, NULL)`)
      .bind(rootAccountId, now.getTime())
      .run()

    const applications = createSystemSessionApplications({
      context: fixture.context,
      jwtSecret: "system-session-test-jwt-secret",
      sessionTtlMilliseconds: 604_800_000,
    })
    expect(applications).not.toBeInstanceOf(Error)
    if (applications instanceof Error) {
      return
    }
    const issuance = requireIssuedSystemSession(
      await applications.issue.execute({
        accountId: rootAccountId,
        tokenVersion: 0,
        now: new Date(),
        auditContext: { authorizationJson: null, metadataJson: null },
      }),
    )

    const clock = { now }
    const app = systemFactory
      .createApp()
      .use("*", systemDatabaseMiddleware)
      .use("*", async (context, next) => {
        context.set("now", () => clock.now)
        await next()
      })
      .get("/system/accounts", ...GET_MANY)
      .post("/system/accounts", ...POST)
      .get("/system/accounts/:accountId", ...GET_ONE)
      .patch("/system/accounts/:accountId", ...PATCH)
    const request = (
      input: Parameters<typeof app.request>[0],
      init?: Parameters<typeof app.request>[1],
    ) =>
      app.request(input, init, {
        DB: fixture.context.env.DB,
        JWT_SECRET: "system-session-test-jwt-secret",
      })
    const client = hc<typeof app>("http://system.test", {
      fetch: request,
      headers: {
        authorization: `Bearer ${issuance.accessToken}`,
        "x-system-step-up": rootStepUpToken,
      },
    })
    const unstepped = await request("/system/accounts", {
      method: "POST",
      headers: { authorization: `Bearer ${issuance.accessToken}` },
    })
    expect(Number(unstepped.status)).toBe(403)

    const created = await client.system.accounts.$post({
      header: { "x-system-step-up": rootStepUpToken },
    })
    expect(created.status).toBe(201)
    const createdBody = await created.json()
    expect("id" in createdBody).toBe(true)
    if (!("id" in createdBody)) {
      return
    }
    expect(createdBody.status).toBe("active")
    expect(createdBody.role_keys).toEqual([])

    const listed = await client.system.accounts.$get()
    expect(listed.status).toBe(200)
    const listedBody = await listed.json()
    expect("total" in listedBody).toBe(true)
    if (!("total" in listedBody)) {
      return
    }
    expect(listedBody.total).toBe(2)

    const detailed = await client.system.accounts[":accountId"].$get({
      param: { accountId: createdBody.id },
    })
    expect(detailed.status).toBe(200)
    expect(await detailed.json()).toMatchObject({ id: createdBody.id, token_version: 0 })

    const suspended = await client.system.accounts[":accountId"].$patch({
      header: { "x-system-step-up": rootStepUpToken },
      param: { accountId: createdBody.id },
      json: { status: "suspended" },
    })
    expect(suspended.status).toBe(200)
    expect(await suspended.json()).toMatchObject({ status: "suspended", token_version: 1 })
    expect(
      await fixture.database
        .prepare(
          "SELECT before_json, after_json FROM system_audit_events WHERE target_id = ?1 AND action = 'system.account.status_updated'",
        )
        .bind(createdBody.id)
        .first<Record<string, unknown>>(),
    ).toEqual({
      before_json: '{"status":"active","token_version":0}',
      after_json: '{"status":"suspended","token_version":1}',
    })

    const selfSuspension = await client.system.accounts[":accountId"].$patch({
      header: { "x-system-step-up": rootStepUpToken },
      param: { accountId: rootAccountId },
      json: { status: "suspended" },
    })
    expect(Number(selfSuspension.status)).toBe(403)
    expect(
      await fixture.database
        .prepare(`SELECT count(*) AS total
           FROM system_audit_events
           WHERE action IN ('system.account.created', 'system.account.status_updated')`)
        .first<Record<string, unknown>>(),
    ).toEqual({ total: 2 })

    const concurrent = await client.system.accounts.$post({
      header: { "x-system-step-up": rootStepUpToken },
    })
    expect(concurrent.status).toBe(201)
    const concurrentBody = await concurrent.json()
    expect("id" in concurrentBody).toBe(true)
    if (!("id" in concurrentBody)) {
      return
    }

    const find = captureMethod(SystemAccountCatalogRepository.prototype, "find")
    const interleaved = vi
      .spyOn(SystemAccountCatalogRepository.prototype, "find")
      .mockImplementationOnce(async function (this: SystemAccountCatalogRepository, accountId) {
        const snapshot = await find(this, accountId)
        expect(snapshot).toMatchObject({ id: concurrentBody.id, status: "active", tokenVersion: 0 })
        clock.now = new Date(now.getTime() + 1000)
        const locked = await client.system.accounts[":accountId"].$patch({
          header: { "x-system-step-up": rootStepUpToken },
          param: { accountId: concurrentBody.id },
          json: { status: "locked" },
        })
        expect(locked.status).toBe(200)
        expect(await locked.json()).toMatchObject({ status: "locked", token_version: 1 })
        clock.now = new Date(now.getTime() + 2000)
        return snapshot
      })
    try {
      const staleSuspension = await client.system.accounts[":accountId"].$patch({
        header: { "x-system-step-up": rootStepUpToken },
        param: { accountId: concurrentBody.id },
        json: { status: "suspended" },
      })
      expect(Number(staleSuspension.status)).toBe(409)
      expect(interleaved).toHaveBeenCalled()
    } finally {
      interleaved.mockRestore()
    }
    expect(
      await fixture.database
        .prepare("SELECT status, token_version, updated_at FROM system_accounts WHERE id = ?1")
        .bind(concurrentBody.id)
        .first<Record<string, unknown>>(),
    ).toEqual({ status: "locked", token_version: 1, updated_at: now.getTime() + 1000 })
    expect(
      (
        await fixture.database
          .prepare(
            "SELECT before_json, after_json FROM system_audit_events WHERE target_id = ?1 AND action = 'system.account.status_updated'",
          )
          .bind(concurrentBody.id)
          .all<Record<string, unknown>>()
      ).results,
    ).toEqual([
      {
        before_json: '{"status":"active","token_version":0}',
        after_json: '{"status":"locked","token_version":1}',
      },
    ])

    const auditFailure = vi
      .spyOn(SystemAuditWriter.prototype, "prepareAppend")
      .mockImplementationOnce(() => [
        fixture.database.prepare("SELECT * FROM missing_audit_table"),
        fixture.database.prepare("SELECT 1"),
      ])
    try {
      const failedSuspension = await client.system.accounts[":accountId"].$patch({
        header: { "x-system-step-up": rootStepUpToken },
        param: { accountId: concurrentBody.id },
        json: { status: "suspended" },
      })
      expect(Number(failedSuspension.status)).toBe(503)
    } finally {
      auditFailure.mockRestore()
    }
    expect(
      await fixture.database
        .prepare("SELECT status, token_version FROM system_accounts WHERE id = ?1")
        .bind(concurrentBody.id)
        .first<Record<string, unknown>>(),
    ).toEqual({ status: "locked", token_version: 1 })

    const retriedSuspension = await client.system.accounts[":accountId"].$patch({
      header: { "x-system-step-up": rootStepUpToken },
      param: { accountId: concurrentBody.id },
      json: { status: "suspended" },
    })
    expect(retriedSuspension.status).toBe(200)
    expect(await retriedSuspension.json()).toMatchObject({ status: "suspended", token_version: 2 })
    expect(
      (
        await fixture.database
          .prepare(
            "SELECT before_json, after_json FROM system_audit_events WHERE target_id = ?1 AND action = 'system.account.status_updated' ORDER BY occurred_at",
          )
          .bind(concurrentBody.id)
          .all<Record<string, unknown>>()
      ).results,
    ).toEqual([
      {
        before_json: '{"status":"active","token_version":0}',
        after_json: '{"status":"locked","token_version":1}',
      },
      {
        before_json: '{"status":"locked","token_version":1}',
        after_json: '{"status":"suspended","token_version":2}',
      },
    ])
    clock.now = now

    await fixture.database
      .prepare(`INSERT INTO system_accounts
           (id, status, token_version, created_at, updated_at)
         VALUES (?1, 'active', 0, ?3, ?3),
                (?2, 'active', 0, ?3, ?3)`)
      .bind(delegatedAdministratorAccountId, scopedPrivilegedAccountId, now.getTime())
      .run()
    const delegatedStepUpToken = await seedSystemStepUpGrant(
      fixture,
      delegatedAdministratorAccountId,
      now,
    )
    await fixture.database
      .prepare(`INSERT INTO system_iam_roles
           (id, key, kind, name, created_at, updated_at)
         VALUES ('adbf4688-13c3-46e8-8262-1ed64af62d89', 'system:delegated-administrator', 'custom',
                 'Delegated administrator', ?1, ?1),
                ('92d93d3c-f92a-4336-86b6-65d1d1556667', 'example:privileged', 'custom',
                 'Scoped privileged role', ?1, ?1)`)
      .bind(now.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_role_permissions (role_id, permission_key)
         VALUES ('adbf4688-13c3-46e8-8262-1ed64af62d89', 'iam:write'),
                ('92d93d3c-f92a-4336-86b6-65d1d1556667', 'example:privileged')`)
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_role_bindings
           (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
         VALUES ('d47efb56-f8b4-4b94-8844-caf7c69588bf', ?1, 'adbf4688-13c3-46e8-8262-1ed64af62d89',
                 NULL, NULL, ?3, NULL),
                ('730ad3cb-8822-4e20-8e2e-868e04df129e', ?2, '92d93d3c-f92a-4336-86b6-65d1d1556667',
                 'example:organization', 'organization-1', ?3, NULL)`)
      .bind(delegatedAdministratorAccountId, scopedPrivilegedAccountId, now.getTime())
      .run()
    const delegatedAdministratorIssuance = requireIssuedSystemSession(
      await applications.issue.execute({
        accountId: delegatedAdministratorAccountId,
        tokenVersion: 0,
        now: new Date(),
        auditContext: { authorizationJson: null, metadataJson: null },
      }),
    )
    const delegatedAdministratorClient = hc<typeof app>("http://system.test", {
      fetch: request,
      headers: {
        authorization: `Bearer ${delegatedAdministratorIssuance.accessToken}`,
        "x-system-step-up": delegatedStepUpToken,
      },
    })

    const unchanged = await delegatedAdministratorClient.system.accounts[":accountId"].$patch({
      header: { "x-system-step-up": delegatedStepUpToken },
      param: { accountId: scopedPrivilegedAccountId },
      json: { status: "active" },
    })
    expect(Number(unchanged.status)).toBe(403)
    expect(await unchanged.text()).not.toContain("role_keys")
    const self = await delegatedAdministratorClient.system.accounts[":accountId"].$patch({
      header: { "x-system-step-up": delegatedStepUpToken },
      param: { accountId: delegatedAdministratorAccountId },
      json: { status: "active" },
    })
    expect(self.status).toBe(200)
    expect(await self.json()).toMatchObject({ status: "active", token_version: 0 })

    const scopedPrivilegeDenial = await delegatedAdministratorClient.system.accounts[
      ":accountId"
    ].$patch({
      header: { "x-system-step-up": delegatedStepUpToken },
      param: { accountId: scopedPrivilegedAccountId },
      json: { status: "suspended" },
    })
    expect(Number(scopedPrivilegeDenial.status)).toBe(403)
    expect(
      await fixture.database
        .prepare("SELECT status, token_version FROM system_accounts WHERE id = ?1")
        .bind(scopedPrivilegedAccountId)
        .first<Record<string, unknown>>(),
    ).toEqual({ status: "active", token_version: 0 })

    // 確定した直後に別の管理者がロールを付けても、元の応答は監査と同じ版を返す。
    const create = captureMethod(SystemAccountCatalogRepository.prototype, "create")
    const assigned = vi
      .spyOn(SystemAccountCatalogRepository.prototype, "create")
      .mockImplementationOnce(async function (this: SystemAccountCatalogRepository, ...args) {
        const result = await create(this, ...args)
        if (result === "created") {
          await fixture.database.batch([
            fixture.database
              .prepare(
                "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES (?,?,'92d93d3c-f92a-4336-86b6-65d1d1556667',?)",
              )
              .bind(crypto.randomUUID(), args[0], args[1].getTime()),
            fixture.database
              .prepare("UPDATE system_accounts SET token_version=token_version+1 WHERE id=?")
              .bind(args[0]),
          ])
        }
        return result
      })
    try {
      const made = await delegatedAdministratorClient.system.accounts.$post({
        header: { "x-system-step-up": delegatedStepUpToken },
      })
      expect(made.status).toBe(201)
      const original = await made.json()
      expect(original).toMatchObject({ status: "active", token_version: 0, role_keys: [] })
      if ("id" in original) {
        expect(
          await fixture.database
            .prepare("SELECT token_version FROM system_accounts WHERE id=?")
            .bind(original.id)
            .first("token_version"),
        ).toBe(1)
      }
    } finally {
      assigned.mockRestore()
    }
  })
})
