import { expect, test } from "vitest"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { requireIssuedSystemSession } from "@tests/system/require-issued-system-session.test-support"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { systemFactory } from "@/api/http/system/system-factory"
import { GET as accounts, POST as createAccount } from "@/routes/system.accounts"
import { PATCH as changeAccount } from "@/routes/system.accounts.$accountId"
import { POST as assign } from "@/routes/system.accounts.$accountId.role-bindings"
import { GET as roles, POST as createRole } from "@/routes/system.roles"
import { GET as role, PATCH as changeRole } from "@/routes/system.roles.$roleId"
import { GET as principals, POST as createPrincipal } from "@/routes/system.principals"
import { PATCH as changePrincipal } from "@/routes/system.principals.$principalId"
import { POST as issueCredential } from "@/routes/system.principals.$principalId.machine-credentials"
import { DELETE as revokeCredential } from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import { GET as connectors, POST as createConnector } from "@/routes/system.connectors"
import { PATCH as changeConnector } from "@/routes/system.connectors.$connectorId"
import { GET as messages } from "@/routes/system.notifications.messages"
import { GET as notifications } from "@/routes/system.notifications"
import { GET as unread } from "@/routes/system.notifications.unread-count"

const actor = new AccountIdValue({ value: "f43d89f4-ac52-411f-828b-78838556ce92" }).value
const target = "28689052-c77f-42e5-8f85-1b461d9f5514"
const roleId = "04635707-bd54-47ea-81d4-38426e3ce8a2"
const principalId = "3aaf5fcf-c1c5-4546-810f-8597f0e1c24c"
const credentialId = "191cfb61-8651-48e7-ba07-a1d05b732365"
const connectorId = "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15"
const connector = {
  id: connectorId,
  key: "test",
  name: "Test",
  direction: "inbound",
  transport: "api",
}
const update = { name: "New", reason: "Test", expected_revision: 1 }
const grant = { name: "Reader", description: null, permission_keys: ["example:read"] }

async function fixture() {
  const f = await SystemSessionTestContext.create()
  const db = f.database
  await execSql(
    db,
    `
    INSERT INTO system_accounts(id,status,token_version,created_at,updated_at)
      VALUES ('${actor}','active',0,100,100), ('${target}','active',0,100,100);
    INSERT INTO system_identity_bindings(id,account_id,provider,subject,created_at,activated_at)
      VALUES ('ac7f571e-ae97-4159-85e1-ba9cf4928de8','${actor}','password','test@example.com',100,100);
    INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at)
      VALUES ('af285551-000d-4320-8ea0-bbfbc6c96a81','system:root','managed','Root',100,100),
      ('${roleId}','example:reader','custom','Reader',100,100);
    INSERT INTO system_iam_role_permissions(role_id,permission_key)
      VALUES ('af285551-000d-4320-8ea0-bbfbc6c96a81','system:admin'), ('${roleId}','example:read');
    INSERT INTO system_role_bindings(id,account_id,role_id,created_at)
      VALUES ('72da13a4-abc7-476f-8499-074d4f8a8854','${actor}','af285551-000d-4320-8ea0-bbfbc6c96a81',100);
    INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at)
      VALUES ('${principalId}','${target}','agent','Agent',1,100,100);
    INSERT INTO system_machine_credentials(id,principal_id,name,secret_hash,status,created_at,updated_at)
      VALUES ('${credentialId}','${principalId}','Existing','${"a".repeat(64)}','active',100,100);
  `,
  )
  const now = new Date()
  const stepUp = await seedSystemStepUpGrant(f, actor, now)
  const jwtSecret = "system-session-test-jwt-secret"
  const session = requireIssuedSystemSession(
    await createSystemSessionApplications({
      context: f.context,
      jwtSecret,
      sessionTtlMilliseconds: 604_800_000,
    }).issue.execute({
      accountId: actor,
      tokenVersion: 0,
      now,
      auditContext: { authorizationJson: null, metadataJson: null },
    }),
  )
  const app = systemFactory
    .createApp()
    .use("*", systemDatabaseMiddleware)
    .use("*", async (c, next) => {
      c.set("now", () => now)
      await next()
    })
    .get("/accounts", ...accounts)
    .post("/accounts", ...createAccount)
    .patch("/accounts/:accountId", ...changeAccount)
    .post("/accounts/:accountId/role-bindings", ...assign)
    .get("/roles", ...roles)
    .post("/roles", ...createRole)
    .get("/roles/:roleId", ...role)
    .patch("/roles/:roleId", ...changeRole)
    .get("/principals", ...principals)
    .post("/principals", ...createPrincipal)
    .patch("/principals/:principalId", ...changePrincipal)
    .post("/principals/:principalId/machine-credentials", ...issueCredential)
    .delete("/principals/:principalId/machine-credentials/:credentialId", ...revokeCredential)
    .get("/connectors", ...connectors)
    .post("/connectors", ...createConnector)
    .patch("/connectors/:connectorId", ...changeConnector)
    .get("/messages", ...messages)
    .get("/notifications", ...notifications)
    .get("/unread", ...unread)

  const call = (path: string, method = "GET", body?: unknown, database = db) =>
    app.request(
      path,
      {
        method,
        headers: {
          authorization: `Bearer ${session.accessToken}`,
          "x-system-step-up": stepUp,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      },
      { DB: database, JWT_SECRET: jwtSecret },
    )
  const logout = () => db.prepare("UPDATE system_sessions SET revoked_at=created_at").run()
  // 読み終わった後、または再認証を消費した後の最初の資格照合と競合させる。
  const interrupted = interruptLocalD1(db, /WITH evaluation AS/i, logout)
  return { db, call, interrupted }
}

test.each([
  "/accounts",
  "/roles",
  `/roles/${roleId}`,
  `/roles/${crypto.randomUUID()}`,
  "/principals",
  "/connectors",
  "/notifications",
  "/messages",
  "/unread",
])("%s の開示直前にログアウトすると、未存在や空の結果も含めて拒否する", async (path) => {
  const f = await fixture()
  const result = await f.call(path, "GET", undefined, f.interrupted)
  expect(result.status).toBe(403)
  expect(await result.text()).not.toContain("Reader")
})

test("変更がない管理操作も、途中でログアウトしたら情報を返さない", async () => {
  const f = await fixture()
  expect((await f.call(`/roles/${roleId}`, "PATCH", grant, f.interrupted)).status).toBe(403)
})

test("同じ接続先を再送しても、資格を失ったら内容を返さない", async () => {
  const f = await fixture()
  expect((await f.call("/connectors", "POST", connector)).status).toBe(201)
  expect((await f.call("/connectors", "POST", connector, f.interrupted)).status).toBe(403)
})

test("直接割り当てられたロールを更新すると自分の認証版も一度だけ進む", async () => {
  const f = await fixture()
  await f.db
    .prepare(
      "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES (?,?,?,100)",
    )
    .bind(crypto.randomUUID(), actor, roleId)
    .run()
  expect(
    (await f.call(`/roles/${roleId}`, "PATCH", { ...grant, permission_keys: ["example:write"] }))
      .status,
  ).toBe(200)
  expect(
    await f.db
      .prepare("SELECT token_version FROM system_accounts WHERE id=?")
      .bind(actor)
      .first("token_version"),
  ).toBe(1)
})

test.each([
  "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES ('af285551-000d-4320-8ea0-bbfbc6c96a81','other:read')",
  `INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES ('${roleId}','other:read')`,
])("ロールの確定中に予定外の権限が加わったら、操作者と対象の変更を取り消す %#", async (query) => {
  const f = await fixture()
  await f.db
    .prepare(`CREATE TRIGGER extra_grant AFTER INSERT ON system_audit_events BEGIN ${query}; END`)
    .run()
  const response = await f.call(`/roles/${roleId}`, "PATCH", { ...grant, name: "New" })
  expect(response.status).toBe(403)
  expect(
    await f.db.prepare("SELECT name FROM system_iam_roles WHERE id=?").bind(roleId).first("name"),
  ).toBe("Reader")
  expect(
    await f.db
      .prepare(
        "SELECT count(*) AS count FROM system_iam_role_permissions WHERE permission_key='other:read'",
      )
      .first("count"),
  ).toBe(0)
})

test.each([
  { path: "/accounts", method: "POST", body: undefined },
  { path: `/accounts/${target}`, method: "PATCH", body: { status: "locked" } },
  {
    path: `/accounts/${target}/role-bindings`,
    method: "POST",
    body: { role_id: roleId, resource: null },
  },
  { path: "/roles", method: "POST", body: { ...grant, key: "example:new" } },
  { path: `/roles/${roleId}`, method: "PATCH", body: { ...grant, name: "New" } },
  { path: "/principals", method: "POST", body: { kind: "agent", name: "New" } },
  { path: `/principals/${principalId}`, method: "PATCH", body: update },
  {
    path: `/principals/${principalId}/machine-credentials`,
    method: "POST",
    body: { name: "New", expires_at: null, reason: "Test" },
  },
  {
    path: `/principals/${principalId}/machine-credentials/${credentialId}`,
    method: "DELETE",
    body: { reason: "Test" },
  },
  { path: "/connectors", method: "POST", body: connector },
  { path: `/connectors/${connectorId}`, method: "PATCH", body: { ...update, status: "disabled" } },
])(
  "$method $path の監査中の再認証失効で保存と監査をともに取り消す",
  async ({ path, method, body }) => {
    const f = await fixture()
    if (path === `/connectors/${connectorId}`) {
      expect((await f.call("/connectors", "POST", connector)).status).toBe(201)
    }
    const snapshot = () =>
      f.db
        .prepare(`SELECT
    (SELECT count(*) FROM system_audit_events) AS events,
    (SELECT count(*) FROM system_accounts) AS accounts,
    (SELECT sum(token_version) FROM system_accounts) AS versions,
    (SELECT count(*) FROM system_role_bindings) AS bindings,
    (SELECT count(*) FROM system_iam_roles) AS roles,
    (SELECT name FROM system_iam_roles WHERE id='${roleId}') AS role,
    (SELECT sum(revision) FROM system_principals) AS principals,
    (SELECT count(*) FROM system_machine_credentials WHERE status='active') AS credentials,
    (SELECT sum(revision) FROM system_connectors) AS connectors`)
        .first()
    const before = await snapshot()
    await f.db
      .prepare(`CREATE TRIGGER cancel_grant AFTER INSERT ON system_audit_events
    BEGIN UPDATE system_step_up_grants SET revoked_at=issued_at; END`)
      .run()
    const refused = await f.call(path, method, body)
    expect(refused.status).toBe(403)
    expect(await refused.text()).not.toContain("secret")
    expect(await snapshot()).toEqual(before)
    await f.db.prepare("DROP TRIGGER cancel_grant").run()
    expect((await f.call(path, method, body)).ok).toBe(true)
  },
)
