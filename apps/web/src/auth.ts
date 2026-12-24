import { isEnabledAuthPath } from "./api/http/auth/auth-path-policy.ts"
import { requiresCurrentSession } from "./api/http/auth/requires-current-session.ts"
import { syncPasswordCredential } from "./api/http/auth/sync-password-credential.ts"
import { PasswordHashValue } from "@open-base/core/system/identity/domain/values/password-hash.value"
import { passkey } from "@better-auth/passkey"
import { bearer, deviceAuthorization } from "better-auth/plugins"
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api"
import type { BetterAuthOptions } from "better-auth"
import { readAuthSessionMethod } from "./api/http/auth/auth-session-method.ts"
import { isFreshSignInSession } from "./api/http/auth/is-fresh-sign-in-session.ts"
import { ensureAuthUser } from "./api/http/auth/ensure-auth-user.ts"
import { cliBrowserSignIn } from "./api/http/auth/cli-browser-sign-in-plugin.ts"
import { oidcSignIn } from "./api/http/auth/oidc-sign-in-plugin.ts"
import { readSignInMethod } from "./api/http/auth/read-sign-in-method.ts"

/** CLIがデバイス認証で名乗るclient ID。MCPはCLIのログインを共有する。 */
const BASE_CLI_CLIENT_ID = "base-cli"

/**
 * 人のサインインは、配備ごとに `SIGN_IN_METHOD` で選んだパスワード・パスキー・OIDCのいずれか一つで行う。
 * パスワード資格情報の正本はSystemに置く。選ばなかった方式のendpointは使わせない。
 *
 * - Better AuthのユーザーIDはSystem AccountのIDと同じ値にする。ユーザーはSystemが本人と
 *   確かめたとき（パスキー招待の登録か、OIDCのsubjectに結び付いたIdentity）だけ作る。
 * - CLIとMCPはデバイス認証で得たセッションtokenをBearerで送る。
 * - 外部のCLIはOIDCで得たaccess tokenを短命のcodeへ替え、ブラウザのセッションへ引き継ぐ。
 * - セッションには発行時のAccountのtoken版と認証方式を残し、APIが毎回Accountの現在状態と照合する。
 *
 */
export default function authOptions({
  defaults,
  env,
}: {
  defaults: BetterAuthOptions
  env: Record<string, unknown>
  request: Request
  dialect: "sqlite"
}): BetterAuthOptions {
  const database = () => readDatabase(env)
  const signInMethod = readSignInMethod(env)
  const pepper =
    typeof env.PEPPER_SECRET === "string" && env.PEPPER_SECRET.length >= 16
      ? env.PEPPER_SECRET
      : null

  return {
    ...defaults,
    appName: "Base",
    emailAndPassword: {
      enabled: signInMethod === "password",
      disableSignUp: true,
      password: {
        hash: async (password) => {
          if (pepper === null) {
            throw new Error("password authentication is not configured")
          }
          return (await PasswordHashValue.derive(password, pepper)).value
        },
        verify: ({ hash, password }) =>
          pepper === null
            ? Promise.resolve(false)
            : new PasswordHashValue({ value: hash }).verify(password, pepper),
      },
    },
    session: {
      additionalFields: {
        accountTokenVersion: { type: "number", required: false, input: false },
        authenticationMethod: { type: "string", required: false, input: false },
        authenticatedAt: { type: "number", required: false, input: false },
      },
    },
    rateLimit: { ...defaults.rateLimit, storage: "database" },
    advanced: {
      ...defaults.advanced,
      database: { generateId: () => crypto.randomUUID() },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!isEnabledAuthPath(ctx.path, signInMethod)) {
          throw APIError.from("NOT_FOUND", disabled)
        }
        if (requiresCurrentSession(ctx.path)) {
          // この前処理はBearerをセッションへ変える処理より先に動く。Bearerを許すと、ここで確かめる本人と
          // 本体が操作する本人がずれ、Bearerだけの要求は失効も直前のサインインも確かめずに通る。
          const authorization =
            ctx.request?.headers.get("authorization") ?? ctx.headers?.get("authorization")
          if (authorization?.toLowerCase().startsWith("bearer ")) {
            throw APIError.from("UNAUTHORIZED", browserSessionRequired)
          }
          const state = await getSessionFromCtx(ctx)
          if (state !== null) {
            const version =
              signInMethod === null
                ? null
                : await accountTokenVersion(database(), {
                    accountId: state.session.userId,
                    provider: signInMethod,
                  })
            if (version instanceof Error) {
              throw APIError.from("SERVICE_UNAVAILABLE", {
                code: "AUTH_UNAVAILABLE",
                message: "authentication unavailable",
              })
            }
            if (
              version === null ||
              version !== state.session.accountTokenVersion ||
              (state.session.authenticationMethod !== "device" &&
                state.session.authenticationMethod !== signInMethod)
            ) {
              throw APIError.from("UNAUTHORIZED", {
                code: "SESSION_REVOKED",
                message: "sign in again",
              })
            }
            if (
              ctx.path.startsWith("/passkey/") &&
              ctx.path !== "/passkey/list-user-passkeys" &&
              !isFreshSignInSession(state.session, new Date())
            ) {
              throw APIError.from("FORBIDDEN", freshSignInRequired)
            }
          }
        }
        if (ctx.path === "/sign-in/email") {
          if (pepper === null) {
            throw APIError.from("SERVICE_UNAVAILABLE", {
              code: "AUTH_UNAVAILABLE",
              message: "authentication unavailable",
            })
          }
          const body: unknown = ctx.body
          if (
            typeof body === "object" &&
            body !== null &&
            "email" in body &&
            typeof body.email === "string"
          ) {
            const email = body.email.trim().toLowerCase()
            const accounts = await passwordAccounts(database())
            await syncPasswordCredential({ accounts, adapter: ctx.context.adapter, email })
            return { context: { body: { ...body, email } } }
          }
        }
        // CLIとMCPへの権限の受け渡しは、直前にサインインした本人だけが承認できる。
        if (ctx.path !== "/device/approve") {
          return
        }
        const state = await getSessionFromCtx(ctx)
        if (state === null || !isFreshSignInSession(state.session, new Date())) {
          throw APIError.from("FORBIDDEN", freshSignInRequired)
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // ユーザーはSystemで本人を確認した経路からだけ、Account IDを指定して作る。
          before: async () => false,
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            const method = readAuthSessionMethod(context?.path)
            if (method === null || signInMethod === null) {
              return false
            }
            if (method !== "device" && method !== signInMethod) {
              return false
            }
            // デバイス認証のセッションは、承認した本人がこの配備の方式でサインインできるかで照合する。
            const tokenVersion = await accountTokenVersion(database(), {
              accountId: session.userId,
              provider: signInMethod,
            })
            if (tokenVersion === null || tokenVersion instanceof Error) {
              return false
            }
            if (method === "password") {
              const body: unknown = context?.body
              if (
                pepper === null ||
                typeof body !== "object" ||
                body === null ||
                !("email" in body) ||
                typeof body.email !== "string" ||
                !("password" in body) ||
                typeof body.password !== "string"
              ) {
                return false
              }
              const accounts = await passwordAccounts(database())
              const credential = await accounts.execute({ email: body.email })
              // 最初の照合中に資格情報が変わっても、古いパスワードへ新しい版のセッションを渡さない。
              if (
                credential === null ||
                credential instanceof Error ||
                credential.accountId !== session.userId ||
                !(await new PasswordHashValue({ value: credential.passwordHash }).verify(
                  body.password,
                  pepper,
                ))
              ) {
                return false
              }
            }
            return {
              data: { ...session, accountTokenVersion: tokenVersion, authenticationMethod: method },
            }
          },
        },
      },
    },
    plugins: [
      ...(defaults.plugins ?? []),
      bearer(),
      deviceAuthorization({
        verificationUri: "/device",
        validateClient: (clientId) => clientId === BASE_CLI_CLIENT_ID,
      }),
      oidcSignIn({ env, database }),
      cliBrowserSignIn({ env, database }),
      passkey({
        rpName: "Base",
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        authentication: {
          afterVerification: async ({ verification }) => {
            if (!verification.authenticationInfo.userVerified) {
              throw APIError.from("UNAUTHORIZED", userVerificationRequired)
            }
          },
        },
        registration: {
          // 招待tokenをcontextで受け取り、サインイン前のパスキー登録を許す。
          requireSession: false,
          resolveUser: async ({ context }) => {
            const { createContext } = await import("@open-base/core/lib/database/create-context")
            const { ReadPasskeyEnrollment } =
              await import("@open-base/core/system/identity/interface/queries/read-passkey-enrollment")
            const enrollment = await new ReadPasskeyEnrollment(createContext(database())).execute({
              token: context ?? "",
              now: new Date(),
            })
            if (enrollment instanceof Error) {
              throw APIError.from("INTERNAL_SERVER_ERROR", unavailable)
            }
            if (enrollment === null) {
              throw APIError.from("BAD_REQUEST", invalidEnrollment)
            }
            return { id: enrollment.accountId, name: enrollment.email }
          },
          afterVerification: async ({ ctx, user, context, verification }) => {
            if (!verification.registrationInfo?.userVerified) {
              throw APIError.from("BAD_REQUEST", userVerificationRequired)
            }
            // サインイン済みの本人が追加するパスキーは、招待なしで登録できる。
            if (context === null || context === undefined) {
              return { userId: user.id }
            }
            const completion = await passkeyEnrollmentCompletion(database())
            const enrollment = await completion.execute({ token: context, now: new Date() })
            if (enrollment instanceof Error) {
              throw APIError.from("INTERNAL_SERVER_ERROR", unavailable)
            }
            if (enrollment === null || enrollment.accountId !== user.id) {
              throw APIError.from("BAD_REQUEST", invalidEnrollment)
            }
            await ensureAuthUser(ctx, enrollment)
            // 招待による復旧は鍵の置き換え。紛失した鍵をサインインに使い続けられないようにする。
            await ctx.context.adapter.deleteMany({
              model: "passkey",
              where: [{ field: "userId", value: enrollment.accountId }],
            })
            return { userId: enrollment.accountId }
          },
        },
      }),
    ],
  }
}

const userVerificationRequired = {
  code: "USER_VERIFICATION_REQUIRED",
  message: "verify your identity with the authenticator",
}

const freshSignInRequired = {
  code: "FRESH_SIGN_IN_REQUIRED",
  message: "sign in again before approving",
}
const browserSessionRequired = {
  code: "BROWSER_SESSION_REQUIRED",
  message: "sign in with a browser",
}
const disabled = { code: "SIGN_IN_METHOD_DISABLED", message: "not found" }

const invalidEnrollment = { code: "INVALID_PASSKEY_ENROLLMENT", message: "invalid enrollment" }
const unavailable = { code: "PASSKEY_ENROLLMENT_UNAVAILABLE", message: "enrollment unavailable" }

function readDatabase(env: Record<string, unknown>): D1Database {
  const database = env.DB
  if (typeof database !== "object" || database === null || !("prepare" in database)) {
    throw new Error("auth: D1 binding DB is missing")
  }
  return database as D1Database
}

async function passwordAccounts(database: D1Database) {
  const execution = await import("@open-base/core/lib/database/create-context")
  const credentialsModule =
    await import("@open-base/core/system/identity/infrastructure/adapters/system-password-credential.adapter")
  const query =
    await import("@open-base/core/system/identity/interface/queries/find-password-sign-in-account")
  const c = execution.createContext(database)
  const credentials = new credentialsModule.SystemPasswordCredentialAdapter(c)
  return new query.FindPasswordSignInAccount(c, credentials)
}

async function accountTokenVersion(
  database: D1Database,
  input: Readonly<{ accountId: string; provider: "password" | "passkey" | "oidc" }>,
) {
  const { createContext } = await import("@open-base/core/lib/database/create-context")
  const { ReadAccountTokenVersion } =
    await import("@open-base/core/system/identity/interface/queries/read-account-token-version")
  return await new ReadAccountTokenVersion(createContext(database)).execute(input)
}

async function passkeyEnrollmentCompletion(database: D1Database) {
  const { createContext } = await import("@open-base/core/lib/database/create-context")
  const { CompletePasskeyEnrollment } =
    await import("@open-base/core/system/identity/application/complete-passkey-enrollment")
  const { SystemPasskeyEnrollmentAdapter } =
    await import("@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter")
  const c = createContext(database)
  return new CompletePasskeyEnrollment(c, {
    enrollments: new SystemPasskeyEnrollmentAdapter(c),
  })
}
