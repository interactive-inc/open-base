import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { requireWorkAccess } from "@/api/http/work/require-work-access"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { testAccountId, testDerivedId } from "@tests/system/system-test-id.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"

/** 他のcontextと製品migrationを使わず、作業の権限・監査・証拠を検証する。 */
export async function createSystemWorkTestFixture() {
  const db = await createLocalD1Database()
  const clock = { now: new Date() }
  /** 作業の入口が受け取る、要求の出どころ。 */
  const requestAudit = {
    requestId: "work-request",
    clientName: "api",
    clientIp: null,
    externalRequestId: null,
  } as const
  const issuedAt = clock.now.getTime() - 1000
  const stepUpToken =
    crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "")
  const stepUpTokens = new Map<string, string>()
  // Account は名前から決まる UUID で作り、呼び出し側は名前でも UUID でも指定できる。
  for (const account of ["owner", "worker", "recipient", "other", "admin"]) {
    const accountId = testAccountId(account)
    await db
      .prepare(
        "INSERT INTO system_accounts (id,status,token_version,created_at,updated_at) VALUES (?1,'active',0,100,100)",
      )
      .bind(accountId)
      .run()
    await db
      .prepare(
        "INSERT INTO system_principals (id,account_id,kind,name,revision,created_at,updated_at) VALUES (?1,?2,?3,'Test operator',1,100,100)",
      )
      .bind(
        testDerivedId("principal", account),
        accountId,
        account === "worker" ? "agent" : "human",
      )
      .run()
    // role と割当の主キーは UUID。role は key の `role:<account>` で引ける。
    const roleId = crypto.randomUUID()
    await db
      .prepare(
        "INSERT INTO system_iam_roles (id,key,kind,name,created_at,updated_at) VALUES (?1,?2,'custom','Test role',100,100)",
      )
      .bind(roleId, `role:${account}`)
      .run()
    for (const permission of account === "admin"
      ? ["system:admin"]
      : [
          "system:work:read",
          "system:work:create",
          "system:work:perform",
          "system:work:review",
          "system:work:manage",
        ]) {
      await db
        .prepare("INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES (?1,?2)")
        .bind(roleId, permission)
        .run()
    }
    await db
      .prepare(
        "INSERT INTO system_role_bindings (id,account_id,role_id,created_at) VALUES (?1,?2,?3,100)",
      )
      .bind(crypto.randomUUID(), accountId, roleId)
      .run()
    if (account !== "worker") {
      const raw = await new SystemSecretValue({ value: `${stepUpToken}${account}` }).hash()
      if (raw instanceof Error) {
        throw raw
      }
      stepUpTokens.set(accountId, raw)
      const hash = await new SystemSecretValue({ value: raw }).hash()
      if (hash instanceof Error) {
        throw hash
      }
      await db
        .prepare(`INSERT INTO system_step_up_grants (id,account_id,token_hash,method,issued_at,expires_at,last_used_at)
        VALUES (?1,?2,?3,'password',?4,?5,?4)`)
        .bind(testDerivedId("step-up", account), accountId, hash, issuedAt, issuedAt + 300000)
        .run()
    }
  }
  await db
    .prepare(`INSERT INTO system_machine_credentials (id,principal_id,name,secret_hash,status,created_at,updated_at,last_used_at)
    VALUES ('087f472e-41a4-42b5-a66f-c625597754b0','ef083a4f-dd0a-42a8-8007-57ab6f2df095','Test credential',?1,'active',100,?2,?2)`)
    .bind("a".repeat(64), issuedAt)
    .run()
  function claims(account: string) {
    return {
      accountId: new AccountIdValue({ value: testAccountId(account) }).value,
      tokenVersion: 0,
      issuedAtMs: issuedAt,
      expiresAtMs: (Math.floor(issuedAt / 1000) + 3600) * 1000,
      machineCredentialId:
        testAccountId(account) === testAccountId("worker")
          ? "087f472e-41a4-42b5-a66f-c625597754b0"
          : null,
      identityBindingId: null,
      sessionFamilyId: null,
    }
  }
  /** 入口と同じ道で主体を確かめ、読み書きの実行環境と資格か、断った理由を返す。 */
  async function access(
    account: string,
    permission: Parameters<typeof requireWorkAccess>[1],
    options: Readonly<{
      stepUpToken?: string
      identityBindingId?: string
      sessionFamilyId?: string
    }> = {},
  ) {
    const results: Awaited<ReturnType<typeof requireWorkAccess>>[] = []
    const failures: Error[] = []
    const authentication = {
      ...claims(account),
      identityBindingId: options.identityBindingId ?? null,
      sessionFamilyId: options.sessionFamilyId ?? null,
    }
    const app = systemFactory
      .createApp()
      .use(systemDatabaseMiddleware, async (c, next) => {
        c.set("now", () => clock.now)
        c.set("userId", authentication.accountId)
        c.set("bearerReadAuthentication", authentication)
        c.set("auditContext", requestAudit)
        await next()
      })
      .onError((error, c) => {
        failures.push(
          error instanceof SystemWorkItemHttpError && error.cause instanceof Error
            ? error.cause
            : error,
        )
        return c.body(null)
      })
    if (options.stepUpToken !== undefined) {
      app.use(requireSystemStepUp)
    }
    app.get("/", async (c) => {
      results.push(await requireWorkAccess(c, permission))
      return c.body(null)
    })
    await app.request(
      "/",
      { headers: { "x-system-step-up": options.stepUpToken ?? "" } },
      { DB: db },
    )
    return results[0] ?? failures[0] ?? new Error("work access was not requested")
  }
  async function authorized(
    account: string,
    permission: Parameters<typeof requireWorkAccess>[1] = "system:work:read",
    protectedOperation = false,
  ) {
    const granted = await access(account, permission, {
      stepUpToken: protectedOperation ? stepUpTokens.get(testAccountId(account)) : undefined,
    })
    if (granted instanceof Error) {
      throw granted
    }
    const repository = new SystemWorkItemRepository(granted.context)
    return {
      authorization: granted.authorization,
      repository: {
        append: repository.append.bind(repository, granted.authorization),
        findCurrent: repository.findCurrent.bind(repository, granted.authorization),
        findCommand: repository.findCommand.bind(repository, granted.authorization),
        list: repository.list.bind(repository, granted.authorization),
        history: repository.history.bind(repository, granted.authorization),
        delete: repository.delete.bind(repository, granted.authorization),
      },
    }
  }
  return { db, clock, requestAudit, claims, access, authorized, stepUpTokens }
}
