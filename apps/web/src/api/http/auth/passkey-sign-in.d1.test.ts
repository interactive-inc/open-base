import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { describe, expect, test } from "vitest"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { drizzle } from "drizzle-orm/d1"
import { z } from "zod"
import defineAuth from "@/auth"
import { schema } from "@/db/auth-schema"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { IssuePasskeyEnrollment } from "@open-base/core/system/identity/application/issue-passkey-enrollment"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { SoftwareWebauthnAuthenticator } from "./software-webauthn-authenticator.test-support"

const origin = "https://auth.example.test"
const optionsSchema = z.object({
  challenge: z.string(),
  user: z.object({ id: z.string() }).optional(),
})
async function createAccount(database: D1Database, email: string) {
  const accountId = new AccountIdValue({ value: crypto.randomUUID() }).value
  const identityId = crypto.randomUUID()
  const now = Date.now()
  await database.batch([
    database
      .prepare(
        "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES (?1, 'active', 0, ?2, ?2)",
      )
      .bind(accountId, now),
    database
      .prepare(
        "INSERT INTO system_identity_bindings (id, account_id, provider, subject, created_at) VALUES (?1, ?2, 'passkey', ?2, ?3)",
      )
      .bind(identityId, accountId, now),
    database
      .prepare(
        "INSERT INTO system_identity_profiles (identity_id, email, email_verified, updated_at) VALUES (?1, ?3, 1, ?2)",
      )
      .bind(identityId, now, email),
  ])
  return accountId
}

async function fixture() {
  const database = await createLocalD1Database()
  const accountId = await createAccount(database, "you@example.com")
  const auth = betterAuth(
    defineAuth({
      dialect: "sqlite",
      request: new Request(origin),
      env: { DB: database, SIGN_IN_METHOD: "passkey" },
      defaults: {
        baseURL: origin,
        secret: "test-only-session-secret-not-for-deployment",
        trustedOrigins: [origin],
        database: drizzleAdapter(drizzle(database, { schema }), { provider: "sqlite", schema }),
      },
    }),
  )
  function browser() {
    const cookies = new Map<string, string>()
    const call = async (path: string, body?: unknown, bearer?: string) => {
      const response = await auth.handler(
        new Request(`${origin}/api/auth${path}`, {
          method: body === undefined ? "GET" : "POST",
          headers: {
            origin,
            "content-type": "application/json",
            cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; "),
            ...(bearer === undefined ? {} : { authorization: `Bearer ${bearer}` }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      )
      for (const header of response.headers.getSetCookie()) {
        const pair = header.split(";")[0] ?? ""
        const split = pair.indexOf("=")
        cookies.set(pair.slice(0, split), pair.slice(split + 1))
      }
      return response
    }
    return { call }
  }
  const invite = async (invited = accountId) => {
    const result = await new IssuePasskeyEnrollment(createContext(database), {
      enrollments: new SystemPasskeyEnrollmentAdapter(createContext(database)),
    }).execute({ accountId: invited, reason: "recovery", issuedByAccountId: null, now: new Date() })
    if (result instanceof Error) {
      throw new Error("invitation failed")
    }
    return result.token
  }
  const enroll = async (client: ReturnType<typeof browser>, token: string, userVerified = true) => {
    const response = await client.call(`/passkey/generate-register-options?context=${token}`)
    expect(response.status).toBe(200)
    const options = optionsSchema.parse(await response.json())
    const authenticator = await SoftwareWebauthnAuthenticator.create(options.user?.id ?? accountId)
    const registered = await client.call("/passkey/verify-registration", {
      name: "Test device",
      createSession: true,
      response: await authenticator.createRegistrationResponse({
        challenge: options.challenge,
        origin,
        rpId: new URL(origin).hostname,
        userVerified,
      }),
    })
    return { authenticator, registered }
  }
  const login = async (
    client: ReturnType<typeof browser>,
    authenticator: SoftwareWebauthnAuthenticator,
    userVerified = true,
  ) => {
    const options = optionsSchema.parse(
      await (await client.call("/passkey/generate-authenticate-options")).json(),
    )
    return client.call("/passkey/verify-authentication", {
      response: await authenticator.createAuthenticationResponse({
        challenge: options.challenge,
        origin,
        rpId: new URL(origin).hostname,
        userVerified,
      }),
    })
  }
  return { database, browser, invite, enroll, login }
}

test("招待から署名付きの鍵を登録し、ログインと復旧で古い鍵・セッションを失効させる", async () => {
  const f = await fixture()
  const first = f.browser()
  const enrolled = await f.enroll(first, await f.invite())
  expect(enrolled.registered.status).toBe(200)
  expect((await f.login(f.browser(), enrolled.authenticator)).status).toBe(200)
  const replacement = await f.enroll(f.browser(), await f.invite())
  expect(replacement.registered.status).toBe(200)
  expect((await first.call("/passkey/list-user-passkeys")).status).toBe(401)
  expect((await f.login(f.browser(), enrolled.authenticator)).status).toBe(401)
  expect((await f.login(f.browser(), replacement.authenticator)).status).toBe(200)
  expect(await f.database.prepare("SELECT COUNT(*) AS total FROM passkey").first("total")).toBe(1)
}, 30_000)

test("認証器で本人確認していない登録とログインを拒否する", async () => {
  const f = await fixture()
  const rejected = await f.enroll(f.browser(), await f.invite(), false)
  expect(rejected.registered.status).toBe(400)
  expect(await f.database.prepare("SELECT COUNT(*) AS total FROM passkey").first("total")).toBe(0)
  const enrolled = await f.enroll(f.browser(), await f.invite())
  expect(enrolled.registered.status).toBe(200)
  expect((await f.login(f.browser(), enrolled.authenticator, false)).status).toBe(401)
}, 30_000)

describe("Bearerで渡されたセッション", () => {
  // 前処理はcookieの本人を確かめ、本体はBearerの本人で動く。両方を許すと、確かめた人と変える対象がずれる。
  async function signedIn() {
    const f = await fixture()
    const victim = f.browser()
    const enrolled = await f.enroll(victim, await f.invite())
    const token = enrolled.registered.headers.get("set-auth-token") ?? ""
    expect(token).not.toBe("")
    const other = f.browser()
    const otherId = await createAccount(f.database, "other@example.com")
    expect((await f.enroll(other, await f.invite(otherId))).registered.status).toBe(200)
    const add = async (client: ReturnType<typeof f.browser>, bearer?: string) => {
      const response = await client.call("/passkey/generate-register-options", undefined, bearer)
      if (response.status !== 200) {
        return response.status
      }
      const options = optionsSchema.parse(await response.json())
      const authenticator = await SoftwareWebauthnAuthenticator.create(options.user?.id ?? "")
      const attestation = await authenticator.createRegistrationResponse({
        challenge: options.challenge,
        origin,
        rpId: new URL(origin).hostname,
        userVerified: true,
      })
      const body = { response: attestation }
      return (await client.call("/passkey/verify-registration", body, bearer)).status
    }
    const passkeys = () =>
      f.database.prepare("SELECT COUNT(*) AS total FROM passkey").first("total")
    return { ...f, victim, other, token, add, passkeys }
  }

  test("自分のcookieに重ねても、cookieなしでも、パスキーを追加できない", async () => {
    const f = await signedIn()
    expect(await f.add(f.other, f.token)).toBe(401)
    expect(await f.add(f.browser(), f.token)).toBe(401)
    expect(await f.passkeys()).toBe(2)
    expect(await f.add(f.victim)).toBe(200)
    expect(await f.passkeys()).toBe(3)
  }, 30_000)

  test("自分のcookieに重ねて、他人の端末の承認やセッションの操作をできない", async () => {
    const f = await signedIn()
    const requested = await f.browser().call("/device/code", { client_id: "base-cli" })
    expect(requested.status).toBe(200)
    const userCode = z.object({ user_code: z.string() }).parse(await requested.json()).user_code
    expect((await f.other.call(`/device?user_code=${userCode}`)).status).toBe(200)
    expect((await f.other.call("/device/approve", { userCode }, f.token)).status).toBe(401)
    expect((await f.other.call("/passkey/list-user-passkeys", undefined, f.token)).status).toBe(401)
    expect((await f.other.call("/revoke-other-sessions", {}, f.token)).status).toBe(401)
    expect((await f.other.call("/device/approve", { userCode })).status).toBe(200)
  }, 30_000)

  test("ログイン状態の読み取りとログアウトには使える", async () => {
    const f = await signedIn()
    expect(await (await f.browser().call("/get-session", undefined, f.token)).json()).not.toBeNull()
    expect((await f.browser().call("/sign-out", {}, f.token)).status).toBe(200)
    expect(await (await f.browser().call("/get-session", undefined, f.token)).json()).toBeNull()
  }, 30_000)
})
