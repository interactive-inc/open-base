import { createContext } from "@open-base/core/lib/database/create-context"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { BootstrapSystemRoot } from "@open-base/core/system/authorization/application/bootstrap-system-root"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { D1SystemRootBootstrapAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/d1-system-root-bootstrap.adapter"
import { describe, expect, test } from "vitest"

const now = new Date("2026-08-19T00:00:00.000Z")
const passwordPepper = "test-only-password-pepper"
async function createFixture(): Promise<{
  application: BootstrapSystemRoot
  database: D1Database
  repository: D1SystemRootBootstrapAdapter
}> {
  const database = await createLocalD1Database()
  // root role を持たない System だけの構成から始める。migration が入れる管理 role を取り除く。
  await execSql(
    database,
    `DELETE FROM system_iam_role_permissions;
     DELETE FROM system_iam_roles;`,
  )
  const repository = new D1SystemRootBootstrapAdapter(createContext(database))
  return {
    application: new BootstrapSystemRoot(createContext(database), {
      rootBootstrapAdapter: repository,
    }),
    database,
    repository,
  }
}

/** 最初のDB操作の結果を返す直前に、一度だけ `interrupt` を終わらせるDB。 */
function interruptedDatabase(database: D1Database, interrupt: () => Promise<unknown>) {
  let interrupted = false
  const afterFirst = async <T>(result: Promise<T>) => {
    const value = await result
    if (!interrupted) {
      interrupted = true
      await interrupt()
    }
    return value
  }
  const statement = (inner: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(inner, {
      get(target, property, receiver) {
        if (property === "bind") {
          return (...values: unknown[]) => statement(target.bind(...values))
        }
        if (property === "all") {
          return () => afterFirst(target.all())
        }
        return Reflect.get(target, property, receiver)
      },
    })
  return new Proxy(database, {
    get(target, property, receiver) {
      if (property === "prepare") {
        return (query: string) => statement(target.prepare(query))
      }
      if (property === "batch") {
        return (statements: D1PreparedStatement[]) => afterFirst(target.batch(statements))
      }
      return Reflect.get(target, property, receiver)
    },
  })
}

async function count(database: D1Database, table: string): Promise<number> {
  const row = await database
    .prepare(`SELECT COUNT(*) AS count FROM ${table}`)
    .first<{ count: number }>()
  return row?.count ?? 0
}

describe("System root bootstrap", () => {
  test("Companyなしでcanonical System Accountとcredentialとglobal rootを原子的に作る", async () => {
    const { application, database } = await createFixture()

    const result = await application.execute({
      email: "  ROOT@Example.COM ",
      password: "correct horse battery staple",
      passwordPepper,
      now,
    })

    expect(result).not.toBeInstanceOf(Error)
    expect(result).toMatchObject({ kind: "created" })
    if (result instanceof Error || result.kind !== "created") {
      throw new Error("bootstrap failed")
    }

    expect(
      await database
        .prepare(`SELECT account.status, account.token_version,
                  identity.provider, identity.subject,
                  profile.email, profile.email_verified,
                  credential.password_hash
           FROM system_accounts account
           INNER JOIN system_identity_bindings identity ON identity.account_id = account.id
           INNER JOIN system_identity_profiles profile ON profile.identity_id = identity.id
           INNER JOIN system_password_credentials credential ON credential.identity_id = identity.id
           WHERE account.id = ?1`)
        .bind(result.accountId)
        .first<Record<string, unknown>>(),
    ).toEqual({
      status: "active",
      token_version: 0,
      provider: "password",
      subject: "root@example.com",
      email: "root@example.com",
      email_verified: 1,
      password_hash: expect.stringMatching(/^pbkdf2\$sha256\$/),
    })
    expect(
      await database
        .prepare(`SELECT role.key, role.kind, binding.resource_type, binding.resource_id
           FROM system_role_bindings binding
           INNER JOIN system_iam_roles role ON role.id = binding.role_id
           WHERE binding.id = ?1`)
        .bind(result.rootBindingId)
        .first<Record<string, unknown>>(),
    ).toEqual({
      key: "system:root",
      kind: "managed",
      resource_type: null,
      resource_id: null,
    })
    expect(
      (
        await database
          .prepare(`SELECT permission_key
           FROM system_iam_role_permissions
           WHERE role_id = (SELECT role_id FROM system_role_bindings WHERE id = ?1)
           ORDER BY permission_key`)
          .bind(result.rootBindingId)
          .all<Record<string, unknown>>()
      ).results,
    ).toEqual([
      { permission_key: "iam:read" },
      { permission_key: "iam:write" },
      { permission_key: "system:admin" },
    ])
    expect(
      await database
        .prepare(`SELECT completed_by_account_id, root_binding_id, completed_at
           FROM system_bootstrap_state`)
        .first<Record<string, unknown>>(),
    ).toEqual({
      completed_by_account_id: result.accountId,
      root_binding_id: result.rootBindingId,
      completed_at: now.getTime(),
    })
    expect(
      await database
        .prepare(`SELECT actor_account_id, action, target_type, target_id, outcome, occurred_at
           FROM system_audit_events`)
        .first<Record<string, unknown>>(),
    ).toEqual({
      actor_account_id: null,
      action: "system.bootstrap.completed",
      target_type: "system_account",
      target_id: result.accountId,
      outcome: "succeeded",
      occurred_at: now.getTime(),
    })
    expect(
      JSON.stringify(
        (await database.prepare("SELECT * FROM system_audit_events").all<Record<string, unknown>>())
          .results,
      ),
    ).not.toContain("root@example.com")
  })

  test("完了後の再実行は既存識別子を返し一行も増やさない", async () => {
    const { application, database } = await createFixture()
    const command = {
      email: "root@example.com",
      password: "correct horse battery staple",
      passwordPepper,
      now,
    }

    const first = await application.execute(command)
    const second = await application.execute(command)
    expect(first).not.toBeInstanceOf(Error)
    if (first instanceof Error || first.kind !== "created") {
      throw new Error("bootstrap failed")
    }
    expect(second).toEqual({
      kind: "already_initialized",
      accountId: first.accountId,
      identityId: first.identityId,
      rootBindingId: first.rootBindingId,
      email: "root@example.com",
      state: "complete",
    })
    expect(await count(database, "system_accounts")).toBe(1)
    expect(await count(database, "system_identity_bindings")).toBe(1)
    expect(await count(database, "system_role_bindings")).toBe(1)
    expect(await count(database, "system_bootstrap_state")).toBe(1)
    expect(await count(database, "system_audit_events")).toBe(1)
  })

  test("Accountが先に存在する不完全環境は上書きせずfail closedする", async () => {
    const { application, database } = await createFixture()
    await execSql(
      database,
      `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES ('c1cf1957-9ca8-4876-91d3-809100404574', 'active', 0, 1, 1)`,
    )

    expect(
      await application.execute({
        email: "root@example.com",
        password: "correct horse battery staple",
        passwordPepper,
        now,
      }),
    ).toEqual({
      kind: "already_initialized",
      accountId: null,
      identityId: null,
      rootBindingId: null,
      email: null,
      state: "account_exists_without_bootstrap_state",
    })
    expect(await count(database, "system_accounts")).toBe(1)
    expect(await count(database, "system_identity_bindings")).toBe(0)
    expect(await count(database, "system_bootstrap_state")).toBe(0)
  })

  test("同時実行でも一方だけを作成し他方は同じ完了状態を読む", async () => {
    const { application, database } = await createFixture()
    const command = {
      email: "root@example.com",
      password: "correct horse battery staple",
      passwordPepper,
      now,
    }

    const results = await Promise.all([application.execute(command), application.execute(command)])

    expect(
      results.filter((result) => !(result instanceof Error) && result.kind === "created"),
    ).toHaveLength(1)
    expect(
      results.filter(
        (result) =>
          !(result instanceof Error) &&
          result.kind === "already_initialized" &&
          result.state === "complete",
      ),
    ).toHaveLength(1)
    expect(await count(database, "system_identity_bindings")).toBe(1)
    expect(await count(database, "system_role_bindings")).toBe(1)
    expect(await count(database, "system_audit_events")).toBe(1)
  })

  test("初期化の有無を読んだ直後に他方が確定しても、同じ完了状態を返す", async () => {
    const { application, database } = await createFixture()
    const command = {
      email: "root@example.com",
      password: "correct horse battery staple",
      passwordPepper,
      now,
    }
    const context = createContext(
      interruptedDatabase(database, async () => {
        expect(await application.execute(command)).toMatchObject({ kind: "created" })
      }),
    )
    const late = new BootstrapSystemRoot(context, {
      rootBootstrapAdapter: new D1SystemRootBootstrapAdapter(context),
    })

    expect(await late.execute(command)).toMatchObject({
      kind: "already_initialized",
      state: "complete",
    })
    expect(await count(database, "system_accounts")).toBe(1)
  })

  test("System監査が保存できなければbootstrap全体と新規root roleをrollbackする", async () => {
    const { application, database } = await createFixture()
    await execSql(
      database,
      `
      CREATE TRIGGER reject_bootstrap_audit
      BEFORE INSERT ON system_audit_events
      BEGIN
        SELECT RAISE(ABORT, 'audit unavailable');
      END;
    `,
    )

    expect(
      await application.execute({
        email: "root@example.com",
        password: "correct horse battery staple",
        passwordPepper,
        now,
      }),
    ).toBeInstanceOf(Error)
    expect(await count(database, "system_accounts")).toBe(0)
    expect(await count(database, "system_identity_bindings")).toBe(0)
    expect(await count(database, "system_iam_roles")).toBe(0)
    expect(await count(database, "system_bootstrap_state")).toBe(0)
    expect(await count(database, "system_audit_events")).toBe(0)
  })

  test("既存managed System root roleを再利用し複数候補なら変更前に拒否する", async () => {
    const first = await createFixture()
    await execSql(
      first.database,
      `
      INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at)
      VALUES ('b1c505c7-e6eb-4456-8ac2-4454a2fd5763', 'example:root', 'managed', 'Example root', 0, 0);
      INSERT INTO system_iam_role_permissions (role_id, permission_key)
      VALUES ('b1c505c7-e6eb-4456-8ac2-4454a2fd5763', 'system:admin');
    `,
    )
    const reused = await first.application.execute({
      email: "root@example.com",
      password: "correct horse battery staple",
      passwordPepper,
      now,
    })
    expect(reused).not.toBeInstanceOf(Error)
    expect(
      await first.database
        .prepare(`SELECT role_id FROM system_role_bindings
           WHERE id = (SELECT root_binding_id FROM system_bootstrap_state)`)
        .first<Record<string, unknown>>(),
    ).toEqual({ role_id: "b1c505c7-e6eb-4456-8ac2-4454a2fd5763" })

    const second = await createFixture()
    await execSql(
      second.database,
      `
      INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at) VALUES
        ('9d26e745-c224-44d6-827b-2c18965b203a', 'system:root-a', 'managed', 'Root A', 0, 0),
        ('b71d0533-2fa3-474e-8541-f33fa06193d9', 'system:root-b', 'managed', 'Root B', 0, 0);
      INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES
        ('9d26e745-c224-44d6-827b-2c18965b203a', 'system:admin'),
        ('b71d0533-2fa3-474e-8541-f33fa06193d9', 'system:admin');
    `,
    )
    expect(
      await second.application.execute({
        email: "root@example.com",
        password: "correct horse battery staple",
        passwordPepper,
        now,
      }),
    ).toBeInstanceOf(Error)
    expect(await count(second.database, "system_identity_bindings")).toBe(0)
    expect(await count(second.database, "system_bootstrap_state")).toBe(0)
  })

  test("不正な時刻・email・passwordはrepositoryへ到達させない", async () => {
    let repositoryCalls = 0
    const repository = repositoryFake(D1SystemRootBootstrapAdapter, {
      bootstrap: async () => {
        repositoryCalls += 1
        return new Error("must not be called")
      },
    })
    const application = new BootstrapSystemRoot(unitContext, {
      rootBootstrapAdapter: repository,
    })

    expect(
      await application.execute({
        email: "root@example.com",
        password: "correct horse battery staple",
        passwordPepper,
        now: new Date(Number.NaN),
      }),
    ).toEqual({ kind: "invalid_input", reason: "invalid_time" })
    expect(
      await application.execute({
        email: "not-an-email",
        password: "a".repeat(12),
        passwordPepper,
        now,
      }),
    ).toEqual({ kind: "invalid_input", reason: "invalid_email" })
    expect(
      await application.execute({
        email: "root@example.com",
        password: "a".repeat(11),
        passwordPepper,
        now,
      }),
    ).toEqual({ kind: "invalid_input", reason: "password_too_short" })
    expect(
      await application.execute({
        email: "root@example.com",
        password: "a".repeat(201),
        passwordPepper,
        now,
      }),
    ).toEqual({ kind: "invalid_input", reason: "password_too_long" })
    expect(repositoryCalls).toBe(0)
  })
})
