import { app } from "@/api/app"
import type { Bindings } from "@/bindings"
import { runScheduledCompanyTodayRefresh } from "@/api/scheduled/run-company-today-refresh"
import { SystemSignedInSessionChannel } from "@/api/http/auth/system-signed-in-session-channel"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadAccountTokenVersion } from "@open-base/core/access/identity/interface/queries/read-account-token-version"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createAttachmentStorage } from "@tests/attachment-storage"

export type Json = Record<string, any>

/** 架空の会社で働く一人。アカウントは入社の登録で決まる。 */
export type Member = { code: string; name: string; accountId: string; employeeId: string }

type Options = Readonly<{
  name: string
  founder: string
  /** 会社を始める日。 */
  starts: string
  fiscalYearStartMonth: number
  features: readonly string[]
  settings?: Partial<Bindings>
}>

type Call = Readonly<{
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  headers?: Record<string, string>
  key?: string
  /** JSONのかわりにそのまま送る本体。 */
  raw?: Uint8Array<ArrayBuffer>
  /** 直前のサインインで再認証してから送る。 */
  stepUp?: boolean
}>

const ORGANIZATION = CompanyOrganizationIdValue.DEFAULT

/**
 * 空のDBから始まる架空の会社。記録は全て利用者と同じHTTPの入口から書き、DBへ直に書かない。時計は会社の中の日付で進み、
 * 日付が変わるたびに製品の定期の処理を動かす。サインインの検証だけは、認証の製品が済ませた後の状態を渡す。
 */
export async function openSimulatedCompany(options: Options) {
  const db = await createLocalD1Database()
  const storage = createAttachmentStorage()
  const settings: Partial<Bindings> = { ...options.settings }
  const requests = { read: 0, write: 0, refused: 0 }
  let now = new Date(options.starts + "T09:00:00+09:00")

  const environment = () =>
    ({
      ...storage.env,
      ATTACHMENT_SCAN_NOT_CONFIGURED: "true",
      DB: db,
      NOW: now.toISOString(),
      BOOTSTRAP_TOKEN: "simulation-bootstrap-token",
      JWT_SECRET: "simulation-signing-secret-value",
      AUDIT_HMAC_SECRET: "simulation-audit-secret-value",
      COMPANY_TIME_ZONE: "Asia/Tokyo",
      SIGN_IN_METHOD: "oidc",
      IDENTITY_ISSUER: "https://identity.example.com",
      OIDC_CLIENT_ID: "example",
      ENABLED_OPT_IN_APPS: options.features.join(","),
      ...settings,
    }) as Bindings

  /** 一つの要求を送る。状態を確かめずに返す。 */
  async function send(accountId: string | null, path: string, body?: unknown, call: Call = {}) {
    let env: object = environment()
    if (accountId !== null) {
      const version = await new ReadAccountTokenVersion(createContext(db)).execute({
        accountId,
        provider: "oidc",
      })
      if (version instanceof Error) {
        throw version
      }
      env = new SystemSignedInSessionChannel({ env }).attach({
        accountId,
        sessionId: crypto.randomUUID(),
        authenticatedAt: now,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 86_400_000),
        method: "oidc",
        accountTokenVersion: version ?? 0,
      })
    }
    const elevated: Record<string, string> = {}
    if (call.stepUp) {
      const granted = await send(accountId, "system/step-up-grants", { method: "session" })
      elevated["x-system-step-up"] = granted.body.step_up_token
    }
    const method = call.method ?? (body === undefined && call.raw === undefined ? "GET" : "POST")
    requests[method === "GET" ? "read" : "write"] += 1
    const response = await app.request(
      "/" + path,
      {
        method,
        headers: {
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
          "x-company-organization-id": ORGANIZATION,
          ...(method === "GET" ? {} : { "idempotency-key": call.key ?? crypto.randomUUID() }),
          ...elevated,
          ...call.headers,
        },
        body: call.raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      },
      env,
    )
    const text = await response.text()
    let parsed: Json = {}
    try {
      parsed = text === "" ? {} : JSON.parse(text)
    } catch {
      parsed = { text }
    }

    return { status: response.status, body: parsed }
  }

  /** 成功するはずの要求。断られたら、何を送って何と言われたかを添えて止まる。 */
  async function ask(member: Member, path: string, body?: unknown, call: Call = {}) {
    const result = await send(member.accountId, path, body, call)
    if (result.status >= 300) {
      throw new Error(
        `${now.toISOString().slice(0, 10)} ${member.name} ${path}: HTTP ${result.status} ${JSON.stringify(result.body)}\n${JSON.stringify(body)?.slice(0, 1500)}`,
      )
    }

    return result.body
  }

  /** 断られるはずの要求。通ってしまうか、理由が違えば止まる。 */
  async function refused(
    member: Member,
    reason: string | number,
    path: string,
    body?: unknown,
    call: Call = {},
  ) {
    const result = await send(member.accountId, path, body, call)
    const text = JSON.stringify(result.body)
    const matched = typeof reason === "number" ? result.status === reason : text.includes(reason)
    if (result.status < 400 || !matched) {
      throw new Error(
        `${member.name} ${path}: ${reason} で断るはずが HTTP ${result.status} ${text}`,
      )
    }
    requests.refused += 1
  }

  const revision = async (member: Member): Promise<number> =>
    (await ask(member, "company/organization-snapshots")).organizationRevision

  const bootstrap = await send(null, "system/bootstrap", {
    token: "simulation-bootstrap-token",
    email: "founder@example.com",
    method: "oidc",
    oidc_subject: "founder",
  })
  if (bootstrap.status !== 201) {
    throw new Error("初期化できません " + JSON.stringify(bootstrap))
  }
  const founder: Member = {
    code: "E001",
    name: options.founder,
    accountId: bootstrap.body.account_id,
    employeeId: "",
  }
  founder.employeeId = (
    await ask(founder, "company/bootstrap", {
      name: options.founder,
      code: founder.code,
      organization_name: options.name,
      representative_name: options.founder,
      initial_responsibilities: [],
      hire_date: options.starts,
      employment_type: "FULL_TIME",
      locale: "ja-JP",
      time_zone: "Asia/Tokyo",
      fiscal_year_start_month: options.fiscalYearStartMonth,
      reason: "会社を始める",
    })
  ).employee_id

  return {
    db,
    storage,
    settings,
    requests,
    founder,
    organizationId: ORGANIZATION,
    send,
    ask,
    refused,
    revision,
    today: () => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10),
    /** 会社の時計を、その日の朝まで進める。戻さない。 */
    async goTo(date: string, time = "09:00") {
      const next = new Date(`${date}T${time}:00+09:00`)
      if (next < now) {
        throw new Error(`時計を戻せません ${now.toISOString()} ${date}`)
      }
      now = next
      const refreshed = await runScheduledCompanyTodayRefresh({
        env: environment(),
        clock: () => now,
      })
      if (refreshed instanceof Error) {
        throw refreshed
      }
    },
  }
}

export type SimulatedCompany = Awaited<ReturnType<typeof openSimulatedCompany>>
