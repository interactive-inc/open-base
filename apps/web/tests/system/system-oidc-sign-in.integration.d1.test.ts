import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadAccountTokenVersion } from "@open-base/core/system/identity/interface/queries/read-account-token-version"
import { ReadOidcSignInAccount } from "@open-base/core/system/identity/interface/queries/read-oidc-sign-in-account"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { describe, expect, test } from "vitest"

const accountId = new AccountIdValue({ value: "3f1c2b8e-7a4d-4e5f-9a6b-1c2d3e4f5a6b" }).value
const identityId = "8a7b6c5d-4e3f-4a1b-9c8d-7e6f5a4b3c2d"
const now = new Date("2026-01-01T00:00:00.000Z").getTime()

async function fixture(
  options: Readonly<{
    activatedAt?: number | null
    revokedAt?: number | null
    status?: string
  }> = {},
) {
  const database = await createLocalD1Database()
  await database.batch([
    database
      .prepare(
        `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
         VALUES (?1, ?2, 3, ?3, ?3)`,
      )
      .bind(accountId, options.status ?? "active", now),
    database
      .prepare(
        `INSERT INTO system_identity_bindings
           (id, account_id, provider, subject, created_at, activated_at, revoked_at)
         VALUES (?1, ?2, 'oidc', 'subject-1', ?3, ?4, ?5)`,
      )
      .bind(
        identityId,
        accountId,
        now,
        options.activatedAt === undefined ? now : options.activatedAt,
        options.revokedAt ?? null,
      ),
    database
      .prepare(
        `INSERT INTO system_identity_profiles (identity_id, email, email_verified, updated_at)
         VALUES (?1, 'you@example.com', 1, ?2)`,
      )
      .bind(identityId, now),
  ])
  return createContext(database)
}

describe("OIDCのサインイン", () => {
  test("有効なIdentityのsubjectからAccountとメールアドレスを引き、OIDCでだけセッションを作れる", async () => {
    const context = await fixture()
    expect(await new ReadOidcSignInAccount(context).execute({ subject: "subject-1" })).toEqual({
      accountId,
      email: "you@example.com",
    })
    expect(
      await new ReadAccountTokenVersion(context).execute({ accountId, provider: "oidc" }),
    ).toBe(3)
    expect(
      await new ReadAccountTokenVersion(context).execute({ accountId, provider: "passkey" }),
    ).toBeNull()
  })

  test("知らないsubjectは見つからない", async () => {
    const context = await fixture()
    expect(await new ReadOidcSignInAccount(context).execute({ subject: "subject-2" })).toBeNull()
    expect(await new ReadOidcSignInAccount(context).execute({ subject: "" })).toBeNull()
  })

  test("有効化前や失効済みのIdentityではサインインできない", async () => {
    for (const options of [{ activatedAt: null }, { revokedAt: now + 1 }]) {
      const context = await fixture(options)
      expect(await new ReadOidcSignInAccount(context).execute({ subject: "subject-1" })).toBeNull()
      expect(
        await new ReadAccountTokenVersion(context).execute({ accountId, provider: "oidc" }),
      ).toBeNull()
    }
  })

  test("停止したAccountではサインインできない", async () => {
    const context = await fixture({ status: "suspended" })
    expect(await new ReadOidcSignInAccount(context).execute({ subject: "subject-1" })).toBeNull()
    expect(
      await new ReadAccountTokenVersion(context).execute({ accountId, provider: "oidc" }),
    ).toBeNull()
  })
})
