import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { PasswordHashValue } from "@open-base/core/system/identity/domain/values/password-hash.value"
import { SystemPasswordCredentialAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-password-credential.adapter"
import { FindPasswordSignInAccount } from "@open-base/core/system/identity/interface/queries/find-password-sign-in-account"
import { afterEach, describe, expect, test, vi } from "vitest"
import { testLiteralId } from "@tests/system/system-test-id.test-support"

const identityOne = testLiteralId("identity-1")

const schema = `
  CREATE TABLE system_accounts (
    id TEXT PRIMARY KEY, legacy_id TEXT UNIQUE, status TEXT NOT NULL, token_version INTEGER NOT NULL,
    closed_at INTEGER,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE system_identity_bindings (
    id TEXT PRIMARY KEY, account_id TEXT NOT NULL, provider TEXT NOT NULL, subject TEXT NOT NULL,
    created_at INTEGER NOT NULL, activated_at INTEGER, revoked_at INTEGER
  );
  CREATE TABLE system_password_credentials (
    identity_id TEXT PRIMARY KEY, password_hash TEXT NOT NULL, changed_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
`

const now = new Date("2026-01-01T00:00:00.000Z")

function findSignInAccount(database: D1Database) {
  const context = createContext(database, () => now)
  return new FindPasswordSignInAccount(
    context,
    new SystemPasswordCredentialAdapter(context),
  ).execute({ email: "account@example.com" })
}

async function insertCredential(
  database: D1Database,
  status = "active",
  activatedAt: number | null = now.getTime(),
) {
  await database
    .prepare(
      `INSERT INTO system_accounts
         (id, status, token_version, closed_at, created_at, updated_at)
       VALUES ('d5858208-e680-4db8-a05d-8bf4f900c24e', ?1, 3, NULL, ?2, ?2)`,
    )
    .bind(status, now.getTime() - 1_000)
    .run()
  await database
    .prepare(
      `INSERT INTO system_identity_bindings
       VALUES ('${identityOne}', 'd5858208-e680-4db8-a05d-8bf4f900c24e', 'password', ?1, ?2, ?3, NULL)`,
    )
    .bind("account@example.com", now.getTime() - 1_000, activatedAt)
    .run()
  await database
    .prepare(
      `INSERT INTO system_password_credentials
       VALUES ('${identityOne}', 'valid-password-hash-value', ?1, ?1, ?1)`,
    )
    .bind(now.getTime() - 1_000)
    .run()
}

describe("サインインに使うパスワードの資格", () => {
  test("有効なAccountとIdentityの資格だけを渡す", async () => {
    const database = await createLocalD1Database({ schema })
    await insertCredential(database)

    expect(await findSignInAccount(database)).toEqual({
      accountId: new AccountIdValue({ value: "d5858208-e680-4db8-a05d-8bf4f900c24e" }).value,
      email: "account@example.com",
      passwordHash: "valid-password-hash-value",
    })
  })

  test.each([
    ["missing", null, null],
    ["suspended", "suspended", now.getTime()],
    ["pending", "active", null],
  ] as const)("%sは資格を渡さない", async (_, status, activatedAt) => {
    const database = await createLocalD1Database({ schema })
    if (status !== null) {
      await insertCredential(database, status, activatedAt)
    }

    expect(await findSignInAccount(database)).toBeNull()
  })

  test("D1障害を資格なしに偽装しない", async () => {
    const database = await createLocalD1Database({ schema })
    await execSql(database, "DROP TABLE system_identity_bindings")

    expect(await findSignInAccount(database)).toBeInstanceOf(Error)
  })
})

const ownerAccountId = new AccountIdValue({ value: "0f3c2d64-5a1e-4c7b-9e2f-6d8a1b3c5e70" }).value
const otherAccountId = new AccountIdValue({ value: "7a9e4b12-3c5d-4f6a-8b7c-9d0e1f2a3b4c" }).value
const firstIdentity = testLiteralId("account-password-first")
const secondIdentity = testLiteralId("account-password-second")

type PasswordIdentitySeed = Readonly<{
  id: string
  accountId: string
  subject: string
  password: string
  createdAt: number
  activatedAt: number | null
  revokedAt: number | null
}>

function hashOf(password: string) {
  return `hash-of:${password}`
}

const pepper = "test-pepper-fixed-value"

/** 照合したhashの順番と回数を調べるため、PBKDF2の計算だけを置き換える。 */
function createAccountService(database: D1Database, verifiedHashes: string[]) {
  vi.spyOn(PasswordHashValue.prototype, "needsRehash", "get").mockReturnValue(false)
  vi.spyOn(PasswordHashValue.prototype, "verify").mockImplementation(async function (
    this: PasswordHashValue,
    password: string,
  ) {
    verifiedHashes.push(this.value)
    return this.value === hashOf(password)
  })
  const repository = new SystemPasswordCredentialAdapter(createContext(database))
  return {
    execute: (command: Omit<Parameters<typeof repository.authenticateAccount>[0], "pepper">) =>
      repository.authenticateAccount({ ...command, pepper }),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

async function insertAccount(database: D1Database, accountId: string) {
  await database
    .prepare(
      `INSERT INTO system_accounts
         (id, status, token_version, closed_at, created_at, updated_at)
       VALUES (?1, 'active', 2, NULL, ?2, ?2)`,
    )
    .bind(accountId, now.getTime() - 10_000)
    .run()
}

async function insertPasswordIdentity(database: D1Database, seed: PasswordIdentitySeed) {
  await database
    .prepare(
      `INSERT INTO system_identity_bindings
       VALUES (?1, ?2, 'password', ?3, ?4, ?5, ?6)`,
    )
    .bind(seed.id, seed.accountId, seed.subject, seed.createdAt, seed.activatedAt, seed.revokedAt)
    .run()
  await database
    .prepare(`INSERT INTO system_password_credentials VALUES (?1, ?2, ?3, ?3, ?3)`)
    .bind(seed.id, hashOf(seed.password), seed.createdAt)
    .run()
}

function activeIdentity(
  id: string,
  password: string,
  createdAt: number,
  accountId: string = ownerAccountId,
): PasswordIdentitySeed {
  return {
    id,
    accountId,
    subject: `${id}@example.com`,
    password,
    createdAt,
    activatedAt: createdAt,
    revokedAt: null,
  }
}

describe("System account password authentication", () => {
  test("同じAccountの有効なlogin IDのどちらのpasswordでも、照合できたIDで認証する", async () => {
    const database = await createLocalD1Database({ schema })
    await insertAccount(database, ownerAccountId)
    await insertPasswordIdentity(
      database,
      activeIdentity(firstIdentity, "first-password", now.getTime() - 2_000),
    )
    await insertPasswordIdentity(
      database,
      activeIdentity(secondIdentity, "second-password", now.getTime() - 1_000),
    )

    for (const [password, identityId] of [
      ["first-password", firstIdentity],
      ["second-password", secondIdentity],
    ] as const) {
      const verifiedHashes: string[] = []
      expect(
        await createAccountService(database, verifiedHashes).execute({
          accountId: ownerAccountId,
          password,
          now,
        }),
      ).toEqual({
        kind: "authenticated",
        accountId: ownerAccountId,
        identityId: new IdentityIdValue({ value: identityId }).value,
        requiresPasswordRehash: false,
        tokenVersion: 2,
      })
      expect(verifiedHashes.at(-1)).toBe(hashOf(password))
    }
  })

  test.each([
    ["pending", null, null],
    ["revoked", now.getTime() - 1_000, now.getTime() - 500],
  ] as const)(
    "%sのlogin IDのpasswordは受理せず、照合もしない",
    async (_, activatedAt, revokedAt) => {
      const database = await createLocalD1Database({ schema })
      await insertAccount(database, ownerAccountId)
      await insertPasswordIdentity(
        database,
        activeIdentity(firstIdentity, "first-password", now.getTime() - 2_000),
      )
      await insertPasswordIdentity(database, {
        ...activeIdentity(secondIdentity, "second-password", now.getTime() - 1_000),
        activatedAt,
        revokedAt,
      })
      const verifiedHashes: string[] = []

      expect(
        await createAccountService(database, verifiedHashes).execute({
          accountId: ownerAccountId,
          password: "second-password",
          now,
        }),
      ).toEqual({ kind: "rejected", reason: "invalid_credentials" })
      expect(verifiedHashes).toEqual([hashOf("first-password")])
    },
  )

  test("別Accountのpasswordと誤ったpasswordを拒否し、有効なIDを1回ずつだけ照合する", async () => {
    const database = await createLocalD1Database({ schema })
    await insertAccount(database, ownerAccountId)
    await insertAccount(database, otherAccountId)
    await insertPasswordIdentity(
      database,
      activeIdentity(firstIdentity, "first-password", now.getTime() - 2_000),
    )
    await insertPasswordIdentity(
      database,
      activeIdentity(secondIdentity, "second-password", now.getTime() - 1_000),
    )
    await insertPasswordIdentity(
      database,
      activeIdentity(
        testLiteralId("other-account-password"),
        "other-password",
        now.getTime() - 1_000,
        otherAccountId,
      ),
    )

    for (const password of ["other-password", "wrong-password"]) {
      const verifiedHashes: string[] = []
      expect(
        await createAccountService(database, verifiedHashes).execute({
          accountId: ownerAccountId,
          password,
          now,
        }),
      ).toEqual({ kind: "rejected", reason: "invalid_credentials" })
      // password を最近変えた ID から照合する。
      expect(verifiedHashes).toEqual([hashOf("second-password"), hashOf("first-password")])
    }
  })

  test("有効なlogin IDが6件以上でも拒否せず、passwordを最近変えた5件を照合する", async () => {
    const database = await createLocalD1Database({ schema })
    await insertAccount(database, ownerAccountId)
    for (let index = 0; index < 6; index += 1) {
      await insertPasswordIdentity(
        database,
        activeIdentity(
          testLiteralId(`account-password-${index}`),
          `password-${index}`,
          now.getTime() - 10_000 + index,
        ),
      )
    }

    const latest: string[] = []
    expect(
      await createAccountService(database, latest).execute({
        accountId: ownerAccountId,
        password: "password-1",
        now,
      }),
    ).toMatchObject({
      kind: "authenticated",
      identityId: new IdentityIdValue({ value: testLiteralId("account-password-1") }).value,
    })
    expect(latest).toEqual(
      ["password-5", "password-4", "password-3", "password-2", "password-1"].map(hashOf),
    )

    // 最も古く変えた 6 件目は照合の対象外。1回の試行の照合は 5 回に収まる。
    const oldest: string[] = []
    expect(
      await createAccountService(database, oldest).execute({
        accountId: ownerAccountId,
        password: "password-0",
        now,
      }),
    ).toEqual({ kind: "rejected", reason: "invalid_credentials" })
    expect(oldest).toHaveLength(5)
  })
})
