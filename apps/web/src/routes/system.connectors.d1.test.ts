import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { systemFactory } from "@/api/http/system/system-factory"
import { PATCH as connectorPATCH } from "@/routes/system.connectors.$connectorId"
import { POST as connectorsPOST } from "@/routes/system.connectors"
import { POST as principalsPOST } from "@/routes/system.principals"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { describe, expect, test } from "vitest"
import { hc } from "hono/client"

const accountId = new AccountIdValue({ value: "0f6cc3a9-017b-4583-bd3c-b5d9c9957a67" }).value
const connectorId = "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15"

/** 保存先の主キーが受け入れない値。文字列のID、大文字のUUID、nil UUID、max UUID。 */
function rejectedIds(label: string, uuid: string): ReadonlyArray<string> {
  return [`${label}:1`, uuid.toUpperCase()]
}

describe("System integration identifier HTTP", () => {
  test("ConnectorはUUIDではない主キーを400で拒否し、UUIDの主キーで作成する", async () => {
    const { client, fixture, stepUpToken } = await createClient()

    for (const id of rejectedIds("connector", connectorId)) {
      const rejected = await client.system.connectors.$post({
        header: { "x-system-step-up": stepUpToken },
        json: connectorInput(id),
      })
      expect({ id, status: Number(rejected.status) }).toEqual({ id, status: 400 })
    }
    expect(await countRows(fixture, "system_connectors")).toBe(0)

    const created = await client.system.connectors.$post({
      header: { "x-system-step-up": stepUpToken },
      json: connectorInput(connectorId),
    })
    expect(created.status).toBe(201)
    expect(await countRows(fixture, "system_connectors")).toBe(1)
  })

  test("Connectorを指すPrincipalの参照も、UUIDではない値を400で拒否し、UUIDで作成する", async () => {
    const { client, fixture, stepUpToken } = await createClient()
    expect(
      (
        await client.system.connectors.$post({
          header: { "x-system-step-up": stepUpToken },
          json: connectorInput(connectorId),
        })
      ).status,
    ).toBe(201)

    for (const id of rejectedIds("connector", connectorId)) {
      const rejected = await client.system.principals.$post({
        header: { "x-system-step-up": stepUpToken },
        json: { kind: "connector", name: "Connector machine", connector_id: id },
      })
      expect({ id, status: Number(rejected.status) }).toEqual({ id, status: 400 })
    }
    expect(await countRows(fixture, "system_principals")).toBe(0)

    const created = await client.system.principals.$post({
      header: { "x-system-step-up": stepUpToken },
      json: { kind: "connector", name: "Connector machine", connector_id: connectorId },
    })
    expect(created.status).toBe(201)
    expect(await countRows(fixture, "system_principals")).toBe(1)
  })

  test("URLで受け取るConnectorの参照も、UUIDではない値を400で拒否する", async () => {
    const { client, stepUpToken } = await createClient()

    for (const id of rejectedIds("connector", connectorId)) {
      const updated = await client.system.connectors[":connectorId"].$patch({
        header: { "x-system-step-up": stepUpToken },
        param: { connectorId: id },
        json: { name: "Generic", status: "disabled", expected_revision: 1, reason: "maintenance" },
      })
      expect({ id, updated: Number(updated.status) }).toEqual({ id, updated: 400 })
    }
  })
})

async function createClient() {
  const fixture = await SystemSessionTestContext.create()
  const now = new Date()
  await fixture.database
    .prepare(`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES (?1, 'active', 0, ?2, ?2)`)
    .bind(accountId, now.getTime())
    .run()
  await execSql(
    fixture.database,
    `INSERT INTO system_iam_roles
       (id, key, kind, name, created_at, updated_at)
     VALUES ('64965518-94f7-440b-87d6-5f01de16a196', 'system:integration', 'managed', 'Integration', 1, 1);
     INSERT INTO system_iam_role_permissions (role_id, permission_key)
     VALUES ('64965518-94f7-440b-87d6-5f01de16a196', 'integration:read'), ('64965518-94f7-440b-87d6-5f01de16a196', 'integration:write'), ('64965518-94f7-440b-87d6-5f01de16a196', 'iam:write');
     INSERT INTO system_role_bindings
       (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
     VALUES ('e8756177-3dce-4eae-8c24-31bd4fff3dca', '${accountId}', '64965518-94f7-440b-87d6-5f01de16a196', NULL, NULL, 1, NULL);`,
  )
  const stepUpToken = await seedSystemStepUpGrant(fixture, accountId, now)
  const applications = createSystemSessionApplications({
    context: fixture.context,
    jwtSecret: "system-session-test-jwt-secret",
    sessionTtlMilliseconds: 604_800_000,
  })
  if (applications instanceof Error) {
    throw applications
  }
  const session = await applications.issue.execute({
    accountId,
    tokenVersion: 0,
    now: new Date(),
    auditContext: { authorizationJson: null, metadataJson: null },
  })
  if (session instanceof Error) {
    throw session
  }
  if (session.kind === "rejected") {
    throw new Error("session was rejected")
  }

  const app = systemFactory
    .createApp()
    .use("*", systemDatabaseMiddleware)
    .use("*", async (context, next) => {
      context.set("now", () => now)
      await next()
    })
    .post("/system/connectors", ...connectorsPOST)
    .patch("/system/connectors/:connectorId", ...connectorPATCH)
    .post("/system/principals", ...principalsPOST)
  const client = hc<typeof app>("http://system.test", {
    fetch: (input: Parameters<typeof app.request>[0], init?: Parameters<typeof app.request>[1]) =>
      app.request(input, init, {
        DB: fixture.context.env.DB,
        JWT_SECRET: "system-session-test-jwt-secret",
        NOW: now.toISOString(),
      }),
    headers: {
      authorization: `Bearer ${session.accessToken}`,
      "x-system-step-up": stepUpToken,
    },
  })

  return { client, fixture, stepUpToken }
}

async function countRows(fixture: SystemSessionTestContext, table: string): Promise<number> {
  const row = await fixture.database
    .prepare(`SELECT count(*) AS total FROM ${table}`)
    .first<{ total: number }>()

  return row?.total ?? Number.NaN
}

function connectorInput(id: string) {
  return {
    id,
    key: "generic",
    name: "Generic",
    direction: "bidirectional" as const,
    transport: "api" as const,
  }
}
