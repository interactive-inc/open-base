import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { resolveOperationPrincipal } from "@/api/http/risk/resolve-operation-principal"
import { databaseMiddleware } from "@/api/database-middleware"
import { describe, expect, test } from "vitest"
import type { Context, Next } from "hono"
import type { HonoEnv } from "@/bindings"
import { factory } from "@/api/http/factory"
import { handleApiError } from "@/api/error-response/handle-api-error"
import { controlHandlers } from "@/api/http/risk/control-operation"
import { requestChannel } from "@/lib/request-channel"
import { requestControls } from "@/lib/request-controls"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { testAccountId } from "@tests/system/system-test-id.test-support"

const now = new Date("2027-04-01T00:00:00.000Z")
const accountId = new AccountIdValue({ value: testAccountId("operation-control") }).value

type Principal = "human" | "agent" | "service" | "anonymous"

/** 認証middlewareが載せる検証済みの値だけを、試験の主体として載せる。 */
function authenticate(c: Context<HonoEnv>, principal: Principal) {
  c.set("now", () => now)
  c.set("resolveOperationPrincipal", () => resolveOperationPrincipal(c))
  c.set("auditContext", {
    requestId: crypto.randomUUID(),
    clientName: "api",
    clientIp: null,
    externalRequestId: null,
  })
  if (principal === "anonymous") {
    return
  }
  c.set("userId", accountId)
  c.set("bearerReadAuthentication", {
    accountId,
    tokenVersion: 0,
    issuedAtMs: now.getTime(),
    expiresAtMs: now.getTime() + 60_000,
    machineCredentialId: principal === "human" ? null : "credential-1",
    identityBindingId: null,
    sessionFamilyId: null,
    machinePrincipalKind:
      principal === "agent" ? "agent" : principal === "service" ? "service" : null,
  })
}

async function setup(database?: D1Database) {
  const db = database ?? (await createLocalD1Database())
  await db
    .prepare(
      "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES (?1, 'active', 0, ?2, ?2)",
    )
    .bind(accountId, now.getTime())
    .run()
  const executed: string[] = []
  const handler =
    (name: string, approve = false) =>
    (c: Context<HonoEnv>) => {
      executed.push(name)
      if (approve) {
        requestControls.mark(c, "approval")
      }
      return c.json({ ok: true })
    }
  const app = factory
    .createApp()
    .use("*", databaseMiddleware)
    .use("*", async (c, next: Next) => {
      authenticate(c, (c.req.header("x-test-principal") ?? "human") as Principal)
      await next()
    })
    .post("/example/undeclared", ...controlHandlers("POST /example/undeclared", [handler("none")]))
    .post("/company/employees", ...controlHandlers("POST /company/employees", [handler("high")]))
    .post(
      "/external/counterparties",
      ...controlHandlers("POST /external/counterparties", [handler("medium")]),
    )
    .put(
      "/company/units/:unit/members/:account",
      ...controlHandlers("PUT /company/units/:unit/members/:account", [handler("joined")]),
    )
    .put(
      "/company/units/:unit/roles/:role",
      ...controlHandlers("PUT /company/units/:unit/roles/:role", [handler("given")]),
    )
    .post(
      "/company/people",
      ...controlHandlers("POST /company/people", [
        (c: Context<HonoEnv>) => {
          executed.push("refused once")
          return executed.length === 1 ? c.json({ error: "conflict" }, 409) : c.json({ ok: true })
        },
      ]),
    )
    .post(
      "/system/roles",
      ...controlHandlers("POST /system/roles", [requireSystemStepUp, handler("critical")]),
    )
    .patch(
      "/system/roles/:roleId",
      ...controlHandlers("PATCH /system/roles/:roleId", [handler("critical")]),
    )
    .post(
      "/system/step-up-grants",
      ...controlHandlers("POST /system/step-up-grants", [handler("self")]),
    )
    .post(
      "/accounting/journals/periods",
      ...controlHandlers("POST /accounting/journals/periods", [
        async (c: Context<HonoEnv>, next: Next) => {
          // 本文の検証を通った値として、route の zValidator と同じ形で本文を渡す。
          c.req.addValidatedData("json", await c.req.json())
          await next()
        },
        (c: Context<HonoEnv>) =>
          handler(
            c.req.header("x-test-approve") === "1" ? "approved" : "unapproved",
            c.req.header("x-test-approve") === "1",
          )(c),
      ]),
    )
    .onError(handleApiError)
  const env = { DB: db } as unknown as HonoEnv["Bindings"]
  const send = (
    path: string,
    options: Readonly<{
      method?: string
      principal?: Principal
      channel?: "mcp"
      headers?: Readonly<Record<string, string>>
      body?: unknown
    }> = {},
  ) => {
    const run = () =>
      app.request(
        path,
        {
          method: options.method ?? "POST",
          headers: {
            "content-type": "application/json",
            "x-test-principal": options.principal ?? "human",
            ...options.headers,
          },
          body: JSON.stringify(options.body ?? {}),
        },
        env,
      )
    return options.channel ? requestChannel.run(options.channel, run) : run()
  }
  const ledger = async () =>
    (
      await db
        .prepare(
          `SELECT phase, operation, feature, level, principal_kind, actor_account_id, step_up, approval,
                  reason_code, status, target_json
             FROM system_operation_controls ORDER BY rowid`,
        )
        .all<Record<string, unknown>>()
    ).results
  return { db, send, ledger, executed }
}

describe("操作の入口の危険度の統制", () => {
  test("宣言の無い操作は実行せずに拒否し、拒否を記録する", async () => {
    const { send, ledger, executed } = await setup()
    const response = await send("/example/undeclared")
    expect(response.status).toBe(403)
    expect(await response.text()).toContain("operation_undeclared")
    expect(executed).toEqual([])
    expect(await ledger()).toEqual([
      expect.objectContaining({
        phase: "denied",
        operation: "POST /example/undeclared",
        feature: null,
        level: "critical",
        principal_kind: "human",
        reason_code: "undeclared",
      }),
    ])
  })

  test("自律のAIは高の書き込みを実行できず、サービスと人は実行の前後を記録して実行する", async () => {
    const { send, ledger, executed } = await setup()
    const denied = await send("/company/employees", { principal: "agent" })
    expect(denied.status).toBe(403)
    expect(await denied.text()).toContain("agent_forbidden")
    expect(executed).toEqual([])

    expect((await send("/company/employees", { principal: "service" })).status).toBe(200)
    expect((await send("/company/employees")).status).toBe(200)
    expect(executed).toEqual(["high", "high"])
    expect(await ledger()).toEqual([
      expect.objectContaining({
        phase: "denied",
        feature: "workforce",
        level: "high",
        principal_kind: "autonomous_agent",
        reason_code: "agent_forbidden",
      }),
      expect.objectContaining({
        phase: "authorized",
        principal_kind: "service",
        step_up: "not_required",
      }),
      expect.objectContaining({ phase: "completed", principal_kind: "service", status: 200 }),
      expect.objectContaining({
        phase: "authorized",
        principal_kind: "human",
        actor_account_id: accountId,
      }),
      expect.objectContaining({
        phase: "completed",
        principal_kind: "human",
        approval: "not_required",
      }),
    ])
  })

  test("チームの一員になるとロールも付くので、自律のAIには人を足させず、ロールも付けさせない", async () => {
    const { send, executed } = await setup()
    for (const path of [
      "/company/units/unit-1/members/account-1",
      "/company/units/unit-1/roles/role-1",
    ]) {
      const denied = await send(path, { method: "PUT", principal: "agent" })
      expect(denied.status).toBe(403)
      expect(await denied.text()).toContain("agent_forbidden")
    }
    expect(executed).toEqual([])

    const person = "/company/units/unit-1/members/account-1"
    expect((await send(person, { method: "PUT" })).status).toBe(200)
    expect((await send(person, { method: "PUT", channel: "mcp" })).status).toBe(200)
    expect(executed).toEqual(["joined", "joined"])
  })

  test("409で断られた書き込みは一度だけ実行し直し、統制の記録は一度にする", async () => {
    const { send, ledger, executed } = await setup()
    expect((await send("/company/people")).status).toBe(200)
    expect(executed).toEqual(["refused once", "refused once"])
    expect(await ledger()).toEqual([
      expect.objectContaining({ phase: "authorized" }),
      expect.objectContaining({ phase: "completed", status: 200 }),
    ])
  })

  test("中の書き込みは自律のAIにも許し、統制の記録を増やさない", async () => {
    const { send, ledger, executed } = await setup()
    expect((await send("/external/counterparties", { principal: "agent" })).status).toBe(200)
    expect(executed).toEqual(["medium"])
    expect(await ledger()).toEqual([])
  })

  test("重大は直前の再認証を求め、人の代理のAIも人が取った再認証だけで実行できる", async () => {
    const { db, send, ledger, executed } = await setup()
    const missing = await send("/system/roles/role-1", { method: "PATCH", channel: "mcp" })
    expect(missing.status).toBe(403)
    expect(await missing.text()).toContain("step_up_required")

    const token = await seedSystemStepUpGrant({ database: db }, accountId, now)
    const allowed = await send("/system/roles/role-1", {
      method: "PATCH",
      channel: "mcp",
      headers: { "x-system-step-up": token },
    })
    expect(allowed.status).toBe(200)
    const forged = await send("/system/roles/role-1", {
      method: "PATCH",
      headers: { "x-system-step-up": "0".repeat(64) },
    })
    expect(forged.status).toBe(403)
    expect(executed).toEqual(["critical"])
    expect(await ledger()).toEqual([
      expect.objectContaining({
        phase: "denied",
        principal_kind: "delegated_agent",
        step_up: "missing",
        reason_code: "step_up_required",
        target_json: JSON.stringify({ roleId: "role-1" }),
      }),
      expect.objectContaining({
        phase: "authorized",
        principal_kind: "delegated_agent",
        level: "critical",
        feature: "roles-and-permissions",
        step_up: "verified",
      }),
      expect.objectContaining({ phase: "completed", step_up: "verified", status: 200 }),
      expect.objectContaining({ phase: "denied", principal_kind: "human", step_up: "missing" }),
    ])
  })

  test("route が先に再認証を確かめた要求では、共通の入口が再び照合しない", async () => {
    const real = await createLocalD1Database()
    let stepUpUses = 0
    const counting = new Proxy(real, {
      get(target, property) {
        if (property === "prepare") {
          return (query: string) => {
            if (/UPDATE system_step_up_grants/.test(query)) {
              stepUpUses += 1
            }
            return target.prepare(query)
          }
        }
        const value = Reflect.get(target, property)
        return typeof value === "function" ? value.bind(target) : value
      },
    })
    const { send, executed } = await setup(counting)
    const token = await seedSystemStepUpGrant({ database: real }, accountId, now)
    const response = await send("/system/roles", { headers: { "x-system-step-up": token } })
    expect(response.status).toBe(200)
    expect(executed).toEqual(["critical"])
    expect(stepUpUses).toBe(1)
  })

  test("自律のAIとサービスは重大を実行できない", async () => {
    const { send, executed } = await setup()
    const agent = await send("/system/roles/role-1", { method: "PATCH", principal: "agent" })
    expect(await agent.text()).toContain("agent_forbidden")
    const service = await send("/system/roles/role-1", { method: "PATCH", principal: "service" })
    expect(await service.text()).toContain("step_up_unavailable")
    expect(executed).toEqual([])
  })

  test("資格を検証する操作そのものは人の代理のAIに実行させない", async () => {
    const { send, executed } = await setup()
    const response = await send("/system/step-up-grants", { channel: "mcp" })
    expect(response.status).toBe(403)
    expect(await response.text()).toContain("self_authentication_forbidden")
    expect((await send("/system/step-up-grants")).status).toBe(200)
    expect(executed).toEqual(["self"])
  })

  test("主体の無い要求は public の入口でなければ拒否する", async () => {
    const { send, ledger, executed } = await setup()
    const response = await send("/external/counterparties", { principal: "anonymous" })
    expect(response.status).toBe(403)
    expect(await response.text()).toContain("authentication_required")
    expect(executed).toEqual([])
    expect(await ledger()).toEqual([
      expect.objectContaining({
        phase: "denied",
        principal_kind: "anonymous",
        actor_account_id: null,
        reason_code: "authentication_required",
      }),
    ])
  })

  test("本文で上がる段階に再認証と承認を当て、業務が承認を確かめたかを記録する", async () => {
    const { db, send, ledger, executed } = await setup()
    expect(
      (
        await send("/accounting/journals/periods", {
          body: { change: { type: "close_requested" } },
        })
      ).status,
    ).toBe(200)
    const closed = { change: { type: "closed", application_number: 1 } }
    const missing = await send("/accounting/journals/periods", { body: closed })
    expect(await missing.text()).toContain("step_up_required")

    const first = await seedSystemStepUpGrant({ database: db }, accountId, now)
    const approved = await send("/accounting/journals/periods", {
      body: closed,
      headers: { "x-system-step-up": first, "x-test-approve": "1" },
    })
    expect(approved.status).toBe(200)
    expect(executed).toEqual(["unapproved", "approved"])
    expect((await ledger()).filter((row) => row.phase !== "denied")).toEqual([
      expect.objectContaining({
        phase: "authorized",
        feature: "journals",
        level: "critical",
        step_up: "verified",
        approval: "required",
      }),
      expect.objectContaining({ phase: "completed", approval: "verified", status: 200 }),
    ])
  })

  test("統制を記録できなければ高の書き込みを実行しない", async () => {
    const real = await createLocalD1Database()
    const failing = new Proxy(real, {
      get(target, property) {
        if (property === "batch") {
          return async () => {
            throw new Error("audit storage is unavailable")
          }
        }
        const value = Reflect.get(target, property)
        return typeof value === "function" ? value.bind(target) : value
      },
    })
    const { send, executed } = await setup(failing)
    const response = await send("/company/employees")
    expect(response.status).toBe(503)
    expect(await response.text()).toContain("operation_control_unavailable")
    expect(executed).toEqual([])
  })

  test("統制の記録は追記だけで、更新と削除を拒否する", async () => {
    const { db, send } = await setup()
    await send("/company/employees")
    await expect(
      db.prepare("UPDATE system_operation_controls SET level = 'low'").run(),
    ).rejects.toThrow(/operation_control_append_only/)
    await expect(db.prepare("DELETE FROM system_operation_controls").run()).rejects.toThrow(
      /operation_control_append_only/,
    )
  })
})
