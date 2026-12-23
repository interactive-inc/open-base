import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { systemFactory } from "@/api/http/system/system-factory"
import { POST } from "@/routes/system.bootstrap"
import { describe, expect, test } from "vitest"
import { hc } from "hono/client"

const now = new Date("2026-01-01T00:00:00.000Z")
const bootstrapToken = "system-bootstrap-test-token"

describe("System Bootstrap HTTP", () => {
  test("single-use credentialでCompanyなしのroot Account一式を一度だけ作る", async () => {
    const fixture = await SystemSessionTestContext.create()
    // root role を持たない System だけの構成から始める。migration が入れる管理 role を取り除く。
    await execSql(
      fixture.database,
      `DELETE FROM system_iam_role_permissions;
       DELETE FROM system_iam_roles;`,
    )
    const app = systemFactory
      .createApp()
      .use("*", systemDatabaseMiddleware)
      .use("*", async (context, next) => {
        context.set("now", () => now)
        await next()
      })
      .post("/system/bootstrap", ...POST)
    const request = (
      input: Parameters<typeof app.request>[0],
      init?: Parameters<typeof app.request>[1],
    ) =>
      app.request(input, init, {
        DB: fixture.context.env.DB,
        BOOTSTRAP_TOKEN: bootstrapToken,
        PEPPER_SECRET: "system-bootstrap-test-pepper",
      })
    const client = hc<typeof app>("http://system.test", { fetch: request })

    const invalidCredential = await client.system.bootstrap.$post({
      json: {
        token: "wrong-bootstrap-token",
        email: "root@example.com",
        password: "correct horse battery staple",
      },
    })
    expect(Number(invalidCredential.status)).toBe(401)

    const created = await client.system.bootstrap.$post({
      json: {
        token: bootstrapToken,
        email: "ROOT@example.com",
        password: "correct horse battery staple",
      },
    })
    expect(created.status).toBe(201)
    const createdBody = await created.json()
    expect("account_id" in createdBody).toBe(true)
    if (!("account_id" in createdBody)) {
      return
    }
    expect(createdBody.email).toBe("root@example.com")
    expect(
      await fixture.database
        .prepare(`SELECT role.key
           FROM system_role_bindings binding
           INNER JOIN system_iam_roles role ON role.id = binding.role_id
           WHERE binding.account_id = ?1 AND binding.revoked_at IS NULL`)
        .bind(createdBody.account_id)
        .first<Record<string, unknown>>(),
    ).toEqual({ key: "system:root" })
    expect(
      (
        await fixture.database
          .prepare(`SELECT permission_key
           FROM system_iam_role_permissions
           ORDER BY permission_key`)
          .all<Record<string, unknown>>()
      ).results,
    ).toEqual([
      { permission_key: "iam:read" },
      { permission_key: "iam:write" },
      { permission_key: "system:admin" },
    ])

    const repeated = await client.system.bootstrap.$post({
      json: {
        token: bootstrapToken,
        email: "other@example.com",
        password: "another correct horse battery staple",
      },
    })
    expect(Number(repeated.status)).toBe(409)
    expect(
      await fixture.database
        .prepare("SELECT count(*) AS total FROM system_accounts")
        .first<Record<string, unknown>>(),
    ).toEqual({
      total: 1,
    })
    expect(
      await fixture.database
        .prepare("SELECT count(*) AS total FROM system_audit_events")
        .first<Record<string, unknown>>(),
    ).toEqual({ total: 1 })
  })

  test("上限の254文字のメールアドレスでも、最初のroot Accountを作る", async () => {
    const fixture = await SystemSessionTestContext.create()
    await execSql(
      fixture.database,
      `DELETE FROM system_iam_role_permissions;
       DELETE FROM system_iam_roles;`,
    )
    const app = systemFactory
      .createApp()
      .use("*", systemDatabaseMiddleware)
      .use("*", async (context, next) => {
        context.set("now", () => now)
        await next()
      })
      .post("/system/bootstrap", ...POST)
    const email = `you@${"a".repeat(238)}.example.com`
    const response = await app.request(
      "/system/bootstrap",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: bootstrapToken, email, method: "passkey" }),
      },
      { DB: fixture.context.env.DB, BOOTSTRAP_TOKEN: bootstrapToken },
    )

    expect([response.status, await response.json()]).toMatchObject([201, { email }])
  })

  test("bootstrap credential未設定時はvalidatorより先に経路を隠す", async () => {
    const fixture = await SystemSessionTestContext.create()
    const app = systemFactory
      .createApp()
      .use("*", systemDatabaseMiddleware)
      .use("*", async (context, next) => {
        context.set("now", () => now)
        await next()
      })
      .post("/system/bootstrap", ...POST)
    const response = await app.request(
      "/system/bootstrap",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      },
      { DB: fixture.context.env.DB, PEPPER_SECRET: "system-bootstrap-test-pepper" },
    )

    expect(response.status).toBe(404)
  })
})
