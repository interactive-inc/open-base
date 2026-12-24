import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { SystemMachineCredentialRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-machine-credential.repository"
import { SystemAccessTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-access-token.adapter"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import { systemFactory } from "@/api/http/system/system-factory"
import { POST } from "@/routes/system.machine-sessions"
import { GET } from "@/routes/system.principals"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import { describe, expect, test } from "vitest"
import { decodeJwt } from "jose"
import { z } from "zod"

const secret = "machine-session-test-signing-secret"
const rawCredential = "1".repeat(64)
const adminAccountId = new AccountIdValue({ value: "3e7d1c2b-4a5f-4b6c-8d9e-0f1a2b3c4d5e" }).value

async function createFixture(kind: "agent" | "service" | "connector" = "service") {
  const fixture = await SystemSessionTestContext.create()
  const clock = { at: new Date() }
  const createdAt = clock.at.getTime() - 1_000
  const expiresAt = clock.at.getTime() + 60_000
  const hash = await new SystemSecretValue({ value: rawCredential }).hash()
  if (hash instanceof Error) {
    throw hash
  }
  await fixture.database
    .prepare(`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES ('13943a8c-a101-4ba6-82d3-560dfa60c19b', 'active', 0, ?1, ?1)`)
    .bind(createdAt)
    .run()
  if (kind === "connector") {
    await fixture.database
      .prepare(`INSERT INTO system_connectors
         (id, key, name, direction, transport, status, revision, created_at, updated_at)
         VALUES ('6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15', 'inbound-test', 'Inbound', 'inbound', 'api', 'active', 1, ?1, ?1)`)
      .bind(createdAt)
      .run()
  }
  await fixture.database
    .prepare(`INSERT INTO system_principals
       (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
       VALUES ('9a98bc39-03b1-4115-9d64-7bd9817b3a8d', '13943a8c-a101-4ba6-82d3-560dfa60c19b', ?1, 'Automation', ?2, 1, ?3, ?3)`)
    .bind(kind, kind === "connector" ? "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15" : null, createdAt)
    .run()
  await fixture.database
    .prepare(`INSERT INTO system_machine_credentials
       (id, principal_id, name, secret_hash, status, created_at, updated_at, expires_at)
       VALUES ('ad6a0f96-902f-4999-84f6-2b9eb703c2ed', '9a98bc39-03b1-4115-9d64-7bd9817b3a8d', 'Primary', ?1, 'active', ?2, ?2, ?3)`)
    .bind(hash, createdAt, expiresAt)
    .run()
  await execSql(
    fixture.database,
    `
    INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at)
    VALUES ('04635707-bd54-47ea-81d4-38426e3ce8a2', 'system:reader', 'custom', 'Reader', 1, 1);
    INSERT INTO system_iam_role_permissions (role_id, permission_key)
    VALUES ('04635707-bd54-47ea-81d4-38426e3ce8a2', 'iam:read');
    INSERT INTO system_role_bindings
    (id, account_id, role_id, created_at, revoked_at)
    VALUES ('72da13a4-abc7-476f-8499-074d4f8a8854', '13943a8c-a101-4ba6-82d3-560dfa60c19b', '04635707-bd54-47ea-81d4-38426e3ce8a2', 1, NULL);
    INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
    VALUES ('${adminAccountId}', 'active', 0, 1, 1);
    INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at)
    VALUES ('5b1f2a0e-7c3d-4e8f-9a6b-1c2d3e4f5a6b', 'system:operator', 'custom', 'Operator', 1, 1);
    INSERT INTO system_iam_role_permissions (role_id, permission_key)
    VALUES ('5b1f2a0e-7c3d-4e8f-9a6b-1c2d3e4f5a6b', 'system:admin');
    INSERT INTO system_role_bindings
    (id, account_id, role_id, created_at, revoked_at)
    VALUES ('6c2a3b1f-8d4e-4f9a-8b7c-2d3e4f5a6b7c', '${adminAccountId}', '5b1f2a0e-7c3d-4e8f-9a6b-1c2d3e4f5a6b', 1, NULL);
  `,
  )
  const app = systemFactory.createApp()
  app.use("*", systemDatabaseMiddleware).use("*", async (context, next) => {
    context.set("now", () => clock.at)
    await next()
  })
  const routes = app.post("/system/machine-sessions", ...POST).get("/system/principals", ...GET)
  const request = (path: string, init?: RequestInit) =>
    routes.request(path, init, {
      DB: fixture.context.env.DB,
      JWT_SECRET: secret,
      NOW: clock.at.toISOString(),
    })
  const issue = (
    credentialId = "ad6a0f96-902f-4999-84f6-2b9eb703c2ed",
    credentialSecret = rawCredential,
  ) =>
    request("/system/machine-sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential_id: credentialId, secret: credentialSecret }),
    })
  const read = (token: string) =>
    request("/system/principals", { headers: { authorization: `Bearer ${token}` } })
  return { fixture, clock, hash, issue, read }
}

async function issuedToken(response: Response): Promise<string> {
  expect(response.status).toBe(201)
  return z.object({ access_token: z.string() }).parse(await response.json()).access_token
}

describe("System machine access token", () => {
  test("一つのcredentialの失効で同じAccountの別credentialまで失効させない", async () => {
    const context = await createFixture()
    const firstToken = await issuedToken(await context.issue())
    const secondSecret = "2".repeat(64)
    const secondHash = await new SystemSecretValue({ value: secondSecret }).hash()
    if (secondHash instanceof Error) {
      throw secondHash
    }
    await context.fixture.database
      .prepare(`INSERT INTO system_machine_credentials
      (id, principal_id, name, secret_hash, status, created_at, updated_at)
      VALUES ('64571a17-dadf-476c-b4ab-d793d738ef0c', '9a98bc39-03b1-4115-9d64-7bd9817b3a8d', 'Secondary', ?1, 'active', ?2, ?2)`)
      .bind(secondHash, context.clock.at.getTime())
      .run()
    const secondToken = await issuedToken(
      await context.issue("64571a17-dadf-476c-b4ab-d793d738ef0c", secondSecret),
    )
    expect((await context.read(firstToken)).status).toBe(200)
    expect((await context.read(secondToken)).status).toBe(200)
    expect(
      await new SystemMachineCredentialRepository(
        createContext(context.fixture.context.env.DB),
      ).revoke(
        adminAccountId,
        "9a98bc39-03b1-4115-9d64-7bd9817b3a8d",
        "ad6a0f96-902f-4999-84f6-2b9eb703c2ed",
        context.clock.at,
        [],
      ),
    ).toBe("revoked")
    expect((await context.read(firstToken)).status).toBe(401)
    expect((await context.read(secondToken)).status).toBe(200)
  })

  test.each(["agent", "service", "connector"] satisfies Array<"agent" | "service" | "connector">)(
    "%sの発行元credentialをtokenへ保持し、失効後は発行済みtokenも拒否する",
    async (kind) => {
      const context = await createFixture(kind)
      const token = await issuedToken(await context.issue())
      expect(decodeJwt(token).machineCredentialId).toBe("ad6a0f96-902f-4999-84f6-2b9eb703c2ed")
      expect((await context.read(token)).status).toBe(200)
      expect(
        await new SystemMachineCredentialRepository(
          createContext(context.fixture.context.env.DB),
        ).revoke(
          adminAccountId,
          "9a98bc39-03b1-4115-9d64-7bd9817b3a8d",
          "ad6a0f96-902f-4999-84f6-2b9eb703c2ed",
          context.clock.at,
          [],
        ),
      ).toBe("revoked")
      expect((await context.read(token)).status).toBe(401)
      expect((await context.issue()).status).toBe(401)
    },
  )

  test("credentialの期限到達でJWTの期限内でも利用できなくなる", async () => {
    const context = await createFixture()
    const token = await issuedToken(await context.issue())
    context.clock.at = new Date(context.clock.at.getTime() + 59_999)
    expect((await context.read(token)).status).toBe(200)
    context.clock.at = new Date(context.clock.at.getTime() + 1)
    expect((await context.read(token)).status).toBe(401)
  })

  test.each(["suspend", "version", "connector"])(
    "%sの変更を発行済みtokenと次のtoken発行の両方へ反映する",
    async (change) => {
      const context = await createFixture("connector")
      const token = await issuedToken(await context.issue())
      expect((await context.read(token)).status).toBe(200)
      if (change === "suspend") {
        // 状態の変更はtoken_versionを同時に進める。次の発行は新しい版でも状態で拒否される。
        await execSql(
          context.fixture.database,
          "UPDATE system_accounts SET status = 'suspended', token_version = token_version + 1",
        )
      } else if (change === "version") {
        await execSql(
          context.fixture.database,
          "UPDATE system_accounts SET token_version = token_version + 1",
        )
      } else {
        await execSql(
          context.fixture.database,
          "UPDATE system_connectors SET status = 'disabled', revision = revision + 1",
        )
      }
      expect((await context.read(token)).status).toBe(401)
      expect((await context.issue()).status).toBe(change === "version" ? 201 : 401)
    },
  )

  test("発行元のない旧機械tokenと別credentialを指定したtokenを拒否する", async () => {
    const context = await createFixture()
    await issuedToken(await context.issue())
    for (const machineCredentialId of [undefined, "unknown-credential"]) {
      const token = await new SystemAccessTokenAdapter(
        createContext(context.fixture.database),
      ).issue({
        accountId: new AccountIdValue({ value: "13943a8c-a101-4ba6-82d3-560dfa60c19b" }).value,
        tokenVersion: 0,
        machineCredentialId,
        secret,
        now: context.clock.at,
      })
      expect(token).not.toBeInstanceOf(Error)
      if (token instanceof Error) {
        throw token
      }
      expect((await context.read(token)).status).toBe(401)
    }
  })

  test("機械tokenでも権限が失効した後は操作を許可しない", async () => {
    const context = await createFixture()
    const token = await issuedToken(await context.issue())
    expect((await context.read(token)).status).toBe(200)
    await execSql(context.fixture.database, "DELETE FROM system_iam_role_permissions")
    expect((await context.read(token)).status).toBe(403)
  })

  test.each(["suspend", "version", "connector"])(
    "認証読取と確定の間の%s変更で使用記録と監査を確定しない",
    async (change) => {
      const context = await createFixture("connector")
      const database = context.fixture.database
      const changeSql =
        change === "suspend"
          ? "UPDATE system_accounts SET status = 'suspended', token_version = token_version + 1"
          : change === "version"
            ? "UPDATE system_accounts SET token_version = token_version + 1"
            : "UPDATE system_connectors SET status = 'disabled', revision = revision + 1"
      // 認証の読取後、確定のbatchを送る直前に別の書き込みを割り込ませる。
      const interleaved = new Proxy(database, {
        get(target, property) {
          if (property === "batch") {
            return async (statements: Array<D1PreparedStatement>) => {
              await execSql(database, changeSql)
              return database.batch(statements)
            }
          }
          const value: unknown = Reflect.get(target, property, target)
          return typeof value === "function" ? value.bind(target) : value
        },
      })
      const result = await new SystemMachineCredentialRepository(
        createContext(interleaved),
      ).authenticate("ad6a0f96-902f-4999-84f6-2b9eb703c2ed", context.hash, context.clock.at, () => [
        database.prepare(
          `INSERT INTO system_audit_events
           (event_id, action, target_type, outcome, occurred_at)
           VALUES ('0f6d1c2e-7a3b-4c4d-9e5f-a1b2c3d4e5f6', 'auth.machine_token.issued', 'credential', 'succeeded', 1)`,
        ),
      ])
      expect(result).toEqual({ kind: "rejected" })
      expect(
        await context.fixture.database
          .prepare("SELECT last_used_at FROM system_machine_credentials")
          .first<Record<string, unknown>>(),
      ).toEqual({ last_used_at: null })
      expect(
        await context.fixture.database
          .prepare("SELECT count(*) AS total FROM system_audit_events")
          .first<Record<string, unknown>>(),
      ).toEqual({ total: 0 })
    },
  )

  test("先に始まった認証が、別の認証の記録した新しい利用時刻を読んでもtokenを発行する", async () => {
    const { fixture, clock, issue } = await createFixture()
    const startedAt = clock.at
    clock.at = new Date(startedAt.getTime() + 10_000)
    await issuedToken(await issue())

    clock.at = startedAt
    await issuedToken(await issue())

    expect(
      await fixture.database
        .prepare(
          "SELECT updated_at, last_used_at FROM system_machine_credentials WHERE id = 'ad6a0f96-902f-4999-84f6-2b9eb703c2ed'",
        )
        .first<Record<string, unknown>>(),
    ).toEqual({
      updated_at: startedAt.getTime() + 10_000,
      last_used_at: startedAt.getTime() + 10_000,
    })
  })

  /** 認証が credential を読んだ後、確定の batch の直前に別の更新を差し込む D1。 */
  function interleavedDatabase(database: D1Connection, interleave: () => Promise<unknown>) {
    let interleaved = false
    return new Proxy(database, {
      get(target, property) {
        if (property === "batch") {
          return async (statements: D1PreparedStatement[]) => {
            if (!interleaved) {
              interleaved = true
              await interleave()
            }
            return target.batch(statements)
          }
        }
        const value = Reflect.get(target, property)
        return typeof value === "function" ? value.bind(target) : value
      },
    })
  }

  test.each(["before-read", "before-batch", "other-revocation"])(
    "失効要求より新しい%sが先に確定しても機械資格を止められる",
    async (order) => {
      const context = await createFixture()
      const token = await issuedToken(await context.issue())
      const requestedAt = context.clock.at
      const laterAt = new Date(requestedAt.getTime() + 5000)
      const repository = new SystemMachineCredentialRepository(
        createContext(context.fixture.context.env.DB),
      )
      const interleave = async () => {
        context.clock.at = laterAt
        if (order === "other-revocation") {
          expect(
            await repository.revoke(
              adminAccountId,
              "9a98bc39-03b1-4115-9d64-7bd9817b3a8d",
              "ad6a0f96-902f-4999-84f6-2b9eb703c2ed",
              laterAt,
              [],
            ),
          ).toBe("revoked")
        } else {
          await issuedToken(await context.issue())
        }
      }
      if (order === "before-read") {
        await interleave()
      }
      const database =
        order === "before-read"
          ? context.fixture.context.env.DB
          : interleavedDatabase(context.fixture.context.env.DB, interleave)
      const result = await new SystemMachineCredentialRepository(createContext(database)).revoke(
        adminAccountId,
        "9a98bc39-03b1-4115-9d64-7bd9817b3a8d",
        "ad6a0f96-902f-4999-84f6-2b9eb703c2ed",
        requestedAt,
        [],
      )
      expect(result).toBe(order === "other-revocation" ? "unchanged" : "revoked")
      const row = await context.fixture.database
        .prepare(
          "SELECT status, updated_at, revoked_at, last_used_at FROM system_machine_credentials WHERE id = ?1",
        )
        .bind("ad6a0f96-902f-4999-84f6-2b9eb703c2ed")
        .first<{ status: string; updated_at: number; revoked_at: number; last_used_at: number }>()
      expect(row).toMatchObject({
        status: "revoked",
        updated_at: laterAt.getTime(),
        revoked_at: laterAt.getTime(),
      })
      expect(row?.last_used_at).toBeLessThanOrEqual(row?.updated_at ?? 0)
      expect((await context.read(token)).status).toBe(401)
      expect((await context.issue()).status).toBe(401)
      expect(
        await repository.revoke(
          adminAccountId,
          "9a98bc39-03b1-4115-9d64-7bd9817b3a8d",
          "ad6a0f96-902f-4999-84f6-2b9eb703c2ed",
          requestedAt,
          [],
        ),
      ).toBe("unchanged")
    },
  )

  test("失効の監査に失敗した場合は資格の状態と時刻を戻す", async () => {
    const context = await createFixture()
    const token = await issuedToken(await context.issue())
    const select = () =>
      context.fixture.database
        .prepare(
          "SELECT status, updated_at, revoked_at, last_used_at FROM system_machine_credentials WHERE id = ?1",
        )
        .bind("ad6a0f96-902f-4999-84f6-2b9eb703c2ed")
        .first<Record<string, unknown>>()
    const before = await select()
    const result = await new SystemMachineCredentialRepository(
      createContext(context.fixture.context.env.DB),
    ).revoke(
      adminAccountId,
      "9a98bc39-03b1-4115-9d64-7bd9817b3a8d",
      "ad6a0f96-902f-4999-84f6-2b9eb703c2ed",
      context.clock.at,
      [context.fixture.database.prepare("SELECT json_extract('', '$')")],
    )
    expect(result).toBeInstanceOf(Error)
    expect(await select()).toEqual(before)
    expect((await context.read(token)).status).toBe(200)
  })

  test("同じ利用時刻を読んだ2つの認証は、先に確定した認証があっても両方成功する", async () => {
    const { fixture, clock, hash } = await createFixture()
    const laterUse = clock.at.getTime() + 5_000
    const database = interleavedDatabase(fixture.context.env.DB, () =>
      fixture.database
        .prepare(
          "UPDATE system_machine_credentials SET updated_at = ?1, last_used_at = ?1 WHERE id = 'ad6a0f96-902f-4999-84f6-2b9eb703c2ed'",
        )
        .bind(laterUse)
        .run(),
    )

    const result = await new SystemMachineCredentialRepository(
      createContext(database),
    ).authenticate("ad6a0f96-902f-4999-84f6-2b9eb703c2ed", hash, clock.at, () => [])

    expect(result).toMatchObject({ kind: "authenticated" })
    expect(
      await fixture.database
        .prepare(
          "SELECT updated_at, last_used_at FROM system_machine_credentials WHERE id = 'ad6a0f96-902f-4999-84f6-2b9eb703c2ed'",
        )
        .first<Record<string, unknown>>(),
    ).toEqual({ updated_at: laterUse, last_used_at: laterUse })
  })

  test("読み取りの後に失効したcredentialは、確定の時点で拒否する", async () => {
    const { fixture, clock, hash } = await createFixture()
    const revokedAt = clock.at.getTime() - 500
    const database = interleavedDatabase(fixture.context.env.DB, () =>
      fixture.database
        .prepare(
          "UPDATE system_machine_credentials SET status = 'revoked', revoked_at = ?1, updated_at = ?1 WHERE id = 'ad6a0f96-902f-4999-84f6-2b9eb703c2ed'",
        )
        .bind(revokedAt)
        .run(),
    )

    const result = await new SystemMachineCredentialRepository(
      createContext(database),
    ).authenticate("ad6a0f96-902f-4999-84f6-2b9eb703c2ed", hash, clock.at, () => [])

    expect(result).toEqual({ kind: "rejected" })
  })
})
