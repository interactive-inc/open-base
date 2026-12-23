import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import { systemFactory } from "@/api/http/system/system-factory"
import type { systemConnectorResponse } from "@/api/http/system/system-connector-response"
import { PATCH as connectorPATCH } from "@/routes/system.connectors.$connectorId"
import { GET as connectorsGET, POST as connectorsPOST } from "@/routes/system.connectors"
import { POST as machineSessionPOST } from "@/routes/system.machine-sessions"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { requireIssuedSystemSession } from "@tests/system/require-issued-system-session.test-support"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { describe, expect, test } from "vitest"
import { hc } from "hono/client"

const accountId = new AccountIdValue({ value: "0f6cc3a9-017b-4583-bd3c-b5d9c9957a67" }).value
const scopedAccountId = new AccountIdValue({ value: "ddb2961e-afa3-4c3b-b707-060e04ee69c5" }).value

describe("System connector HTTP", () => {
  test("Connectorの作成・再送・停止を監査し、停止したConnectorの機械Principalを拒否する", async () => {
    const fixture = await SystemSessionTestContext.create()
    const clock = { value: new Date() }
    await seedAuthorization(fixture, clock.value)
    const stepUpToken = await seedSystemStepUpGrant(fixture, accountId, clock.value)
    const session = await issueSession(fixture, accountId)

    const app = systemFactory
      .createApp()
      .use("*", systemDatabaseMiddleware)
      .use("*", async (context, next) => {
        context.set("now", () => clock.value)
        await next()
      })
      .get("/system/connectors", ...connectorsGET)
      .post("/system/connectors", ...connectorsPOST)
      .patch("/system/connectors/:connectorId", ...connectorPATCH)
      .post("/system/machine-sessions", ...machineSessionPOST)
    const request = (
      input: Parameters<typeof app.request>[0],
      init?: Parameters<typeof app.request>[1],
    ) =>
      app.request(input, init, {
        DB: fixture.context.env.DB,
        JWT_SECRET: "system-session-test-jwt-secret",
        NOW: clock.value.toISOString(),
      })
    const client = hc<typeof app>("http://system.test", {
      fetch: request,
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        "x-system-step-up": stepUpToken,
      },
    })

    const connector = await client.system.connectors.$post({
      header: { "x-system-step-up": stepUpToken },
      json: connectorInput(),
    })
    expect(connector.status).toBe(201)
    const createdAt = clock.value.toISOString()
    const connectorResponse: ReturnType<typeof systemConnectorResponse> = {
      ...connectorInput(),
      status: "active",
      revision: 1,
      created_at: createdAt,
      updated_at: createdAt,
    }
    expect(await connector.json()).toEqual({ connector: connectorResponse, replayed: false })
    const createdConnectors = await client.system.connectors.$get()
    expect(await createdConnectors.json()).toEqual({ connectors: [connectorResponse] })
    clock.value = new Date(clock.value.getTime() + 1_000)
    const connectorReplay = await client.system.connectors.$post({
      header: { "x-system-step-up": stepUpToken },
      json: connectorInput(),
    })
    expect(connectorReplay.status).toBe(200)
    expect(await connectorReplay.json()).toEqual({ connector: connectorResponse, replayed: true })
    const machineCredential = await seedConnectorMachine(fixture, clock.value)
    const machineLogin = await app.request(
      "/system/machine-sessions",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(machineCredential),
      },
      {
        DB: fixture.context.env.DB,
        JWT_SECRET: "system-session-test-jwt-secret",
        NOW: clock.value.toISOString(),
      },
    )
    expect(machineLogin.status).toBe(201)
    const auditedResponses = await fixture.database
      .prepare(`SELECT action, before_json, after_json FROM system_audit_events
         WHERE target_type = 'system:connector'
         ORDER BY occurred_at, action`)
      .all<{ action: string; before_json: string | null; after_json: string }>()
    expect(
      auditedResponses.results.map((event) => ({
        action: event.action,
        before: event.before_json === null ? null : JSON.parse(event.before_json),
        after: JSON.parse(event.after_json),
      })),
    ).toEqual([{ action: "system.connector.created", before: null, after: connectorResponse }])

    const scopedSession = await issueSession(fixture, scopedAccountId)
    const scopedStepUpToken = await seedSystemStepUpGrant(fixture, scopedAccountId, clock.value)
    const scopedClient = hc<typeof app>("http://system.test", {
      fetch: request,
      headers: { authorization: `Bearer ${scopedSession.accessToken}` },
    })
    const denied = await scopedClient.system.connectors[":connectorId"].$patch({
      header: { "x-system-step-up": scopedStepUpToken },
      param: { connectorId: "0d9e8f7a-6b5c-4d3e-8f2a-1b0c9d8e7f6a" },
      json: { name: "Generic", status: "disabled", expected_revision: 1, reason: "maintenance" },
    })
    expect(Number(denied.status)).toBe(403)

    clock.value = new Date(clock.value.getTime() + 1_000)
    const disabled = await scopedClient.system.connectors[":connectorId"].$patch({
      header: { "x-system-step-up": scopedStepUpToken },
      param: { connectorId: "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15" },
      json: {
        name: "Generic",
        status: "disabled",
        expected_revision: 1,
        reason: "maintenance",
      },
    })
    expect(disabled.status).toBe(200)
    const disabledResponse: ReturnType<typeof systemConnectorResponse> = {
      ...connectorResponse,
      status: "disabled",
      revision: 2,
      updated_at: clock.value.toISOString(),
    }
    expect(await disabled.json()).toEqual({ connector: disabledResponse })
    const updatedConnectors = await client.system.connectors.$get()
    expect(await updatedConnectors.json()).toEqual({ connectors: [disabledResponse] })
    const disabledMachineLogin = await app.request(
      "/system/machine-sessions",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(machineCredential),
      },
      {
        DB: fixture.context.env.DB,
        JWT_SECRET: "system-session-test-jwt-secret",
        NOW: clock.value.toISOString(),
      },
    )
    expect(Number(disabledMachineLogin.status)).toBe(401)
    expect(
      await fixture.database
        .prepare(`SELECT count(*) AS total FROM system_audit_events
           WHERE action IN ('auth.machine_token.issued', 'system.connector.updated')`)
        .first<Record<string, unknown>>(),
    ).toEqual({ total: 2 })
  })
})

async function seedAuthorization(fixture: SystemSessionTestContext, now: Date): Promise<void> {
  await fixture.database
    .prepare(`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES (?1, 'active', 0, ?2, ?2)`)
    .bind(accountId, now.getTime())
    .run()
  await fixture.database
    .prepare(`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES (?1, 'active', 0, ?2, ?2)`)
    .bind(scopedAccountId, now.getTime())
    .run()
  await execSql(
    fixture.database,
    `INSERT INTO system_iam_roles
       (id, key, kind, name, created_at, updated_at)
     VALUES ('64965518-94f7-440b-87d6-5f01de16a196', 'system:integration', 'managed', 'Integration', 1, 1);
     INSERT INTO system_iam_role_permissions (role_id, permission_key)
     VALUES ('64965518-94f7-440b-87d6-5f01de16a196', 'integration:read'), ('64965518-94f7-440b-87d6-5f01de16a196', 'integration:write');
     INSERT INTO system_role_bindings
       (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
     VALUES ('e8756177-3dce-4eae-8c24-31bd4fff3dca', '0f6cc3a9-017b-4583-bd3c-b5d9c9957a67', '64965518-94f7-440b-87d6-5f01de16a196', NULL, NULL, 1, NULL);
     INSERT INTO system_iam_roles
       (id, key, kind, resource_type, name, created_at, updated_at)
     VALUES ('1d6b0d20-37d4-4ff5-8a67-96df56cb1a57', 'system:scoped-integration', 'custom',
             'system:connector', 'Scoped integration', 1, 1);
     INSERT INTO system_iam_role_permissions (role_id, permission_key)
     VALUES ('1d6b0d20-37d4-4ff5-8a67-96df56cb1a57', 'integration:read'),
            ('1d6b0d20-37d4-4ff5-8a67-96df56cb1a57', 'integration:write');
     INSERT INTO system_role_bindings
       (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
     VALUES ('0613ddf2-ccf9-4eee-8a22-f81759d2043a', 'ddb2961e-afa3-4c3b-b707-060e04ee69c5',
             '1d6b0d20-37d4-4ff5-8a67-96df56cb1a57', 'system:connector', '6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15', 1, NULL);`,
  )
}

async function issueSession(
  fixture: SystemSessionTestContext,
  requestedAccountId: typeof accountId,
) {
  const applications = createSystemSessionApplications({
    context: fixture.context,
    jwtSecret: "system-session-test-jwt-secret",
    sessionTtlMilliseconds: 604_800_000,
  })
  if (applications instanceof Error) {
    throw applications
  }
  return requireIssuedSystemSession(
    await applications.issue.execute({
      accountId: requestedAccountId,
      tokenVersion: 0,
      now: new Date(),
      auditContext: { authorizationJson: null, metadataJson: null },
    }),
  )
}

function connectorInput(): {
  id: string
  key: string
  name: string
  direction: "bidirectional"
  transport: "api"
} {
  return {
    id: "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15",
    key: "generic",
    name: "Generic",
    direction: "bidirectional",
    transport: "api",
  }
}

async function seedConnectorMachine(
  fixture: SystemSessionTestContext,
  now: Date,
): Promise<Readonly<{ credential_id: string; secret: string }>> {
  const secret = "2".repeat(64)
  const secretHash = await new SystemSecretValue({ value: secret }).hash()
  if (secretHash instanceof Error) {
    throw secretHash
  }
  await execSql(
    fixture.database,
    `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
     VALUES ('273f37ff-0810-4afe-ac1e-fb6dfeae40c7', 'active', 0, ${now.getTime()}, ${now.getTime()});
     INSERT INTO system_principals
       (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
     VALUES ('94f3adc1-5bf4-40c9-8b24-dd3bbc3ff8e9', '273f37ff-0810-4afe-ac1e-fb6dfeae40c7', 'connector',
             'Connector machine', '6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15', 1, ${now.getTime()}, ${now.getTime()});`,
  )
  await fixture.database
    .prepare(`INSERT INTO system_machine_credentials
         (id, principal_id, name, secret_hash, status, created_at, updated_at,
          expires_at, last_used_at, revoked_at)
       VALUES ('d186abc8-6d6e-4835-aaa8-55bbc51dcd41', '94f3adc1-5bf4-40c9-8b24-dd3bbc3ff8e9', 'Primary', ?1, 'active',
               ?2, ?2, NULL, NULL, NULL)`)
    .bind(secretHash, now.getTime())
    .run()
  return { credential_id: "d186abc8-6d6e-4835-aaa8-55bbc51dcd41", secret }
}
