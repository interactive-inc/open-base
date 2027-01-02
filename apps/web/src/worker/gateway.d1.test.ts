import { bootstrapSystemRoot } from "@tests/system/bootstrap-system-root.test-support"
import { expect, test } from "vitest"
import { createSystemExternalAccessToken } from "@tests/system/create-system-external-access-token.test-support"
import { createSystemIdentityTestKey } from "@tests/system/create-system-identity-test-key.test-support"
import { createAttachmentUpload } from "@tests/system/create-attachment-upload.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { grantPermissions } from "@tests/grant-permissions"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"
import { gateway } from "./gateway"
import type { Environment } from "./environment"

const origin = "https://base.localhost"
const issuer = "https://identity.example.com"
const resource = origin + "/connector"
const audience = origin + "/api"
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} }

/** 外部のIDと結び付いたAccountと、その外部IDの資格を宛先ごとに発行する関数。 */
async function externalAccount() {
  const DB = await createLocalD1Database()
  const key = await createSystemIdentityTestKey()
  const id = crypto.randomUUID()
  await DB.batch([
    DB.prepare(
      "INSERT INTO system_accounts (id,status,token_version,created_at,updated_at) VALUES (?1,'active',0,0,0)",
    ).bind(id),
    DB.prepare(
      "INSERT INTO system_identity_bindings (id,account_id,provider,subject,created_at,activated_at) VALUES (?1,?2,'oidc','known',0,0)",
    ).bind(crypto.randomUUID(), id),
  ])
  const env: Environment = {
    DB,
    API_ORIGIN: origin,
    ACCESS_MODE: "local",
    CONNECTION_PROFILE: "both",
    CONNECTOR_METADATA_URL: issuer + "/resource",
    IDENTITY_ACCESS_TOKEN_ISSUER: issuer,
    IDENTITY_ACCESS_TOKEN_AUDIENCE: audience,
    IDENTITY_JWKS: key.jwks,
    JWT_SECRET: "test-only-credential-for-gateway-test",
    AUDIT_HMAC_SECRET: "test-only-audit-key-for-gateway-test",
    COMPANY_TIME_ZONE: "Asia/Tokyo",
  }
  const issue = (aud: string | string[]) =>
    createSystemExternalAccessToken({
      signingKey: key.signingKey,
      keyId: key.keyId,
      now: new Date(),
      subject: "known",
      issuer,
      audience: aud,
      claims: { email: "you@example.com", email_verified: true, name: "Example" },
    })
  return { DB, id, env, issue }
}

test("HTTPとMCPはAccessを必須とし、専用宛先・通常宛先・失効を区別する", async () => {
  const { DB, id, env, issue } = await externalAccount()
  const normal = await issue(audience),
    special = await issue(resource),
    mixed = await issue([resource, audience])
  const call = (
    path: string,
    token?: string,
    method = "tools/list",
    params: unknown = {},
    overrides: Partial<Environment> = {},
  ) =>
    gateway.fetch(
      new Request(origin + path, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(token ? { authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
      { ...env, ...overrides },
      ctx,
    )
  const locked = {
    ACCESS_MODE: "required",
    ACCESS_ISSUER: "https://example.cloudflareaccess.com",
    ACCESS_AUDIENCE: "example",
  }
  for (const path of [
    "/",
    "/api/system/health",
    "/mcp",
    "/connector/",
    "/connector/other",
    "/sign-in",
    "/decisions/tasks/" + id,
  ]) {
    expect((await call(path, undefined, "tools/list", {}, locked)).status).toBe(401)
  }
  expect((await call("/connector")).headers.get("www-authenticate")).toContain(issuer + "/resource")
  expect((await call("/mcp")).status).toBe(401)
  expect((await call("/connector", normal)).status).toBe(401)
  expect((await call("/mcp", special)).status).toBe(401)
  expect((await call("/mcp", mixed)).status).toBe(401)
  expect((await call("/connector", mixed)).status).toBe(401)
  expect(
    (await call("/mcp", normal, "tools/list", {}, { CONNECTION_PROFILE: "connector" })).status,
  ).toBe(404)
  expect(
    (await call("/connector", special, "tools/list", {}, { CONNECTION_PROFILE: "access" })).status,
  ).toBe(404)
  const response = await call("/connector", special)
  expect(response.status).toBe(200)
  const list = await response.text()
  expect(list).toContain("request_foundation_api")
  expect(list).not.toContain("upload_attachment")
  expect(list).not.toContain("output_path")
  const denied = await call("/connector", special, "tools/call", {
    name: "request_foundation_api",
    arguments: { path: "/system/accounts" },
  })
  const deniedResult = (await denied.json()) as {
    result: { isError?: boolean; content: { text: string }[] }
  }
  expect(deniedResult.result.isError).toBe(true)
  expect(deniedResult.result.content[0]?.text).toContain("403")
  const read = await call("/mcp", normal, "tools/call", {
    name: "request_foundation_api",
    arguments: { path: "/system/health" },
  })
  expect(await read.text()).toContain("ok")
  const url = await call("/connector", special, "tools/call", {
    name: "get_decision_url",
    arguments: { kind: "application", id: "13" },
  })
  expect(await url.text()).toContain(origin + "/decisions/applications/13")
  const task = await call("/connector", special, "tools/call", {
    name: "tasks_approve",
    arguments: { id },
  })
  const decisionPath = origin + "/decisions/tasks/" + id
  expect(await task.text()).toContain(decisionPath)
  const page = await gateway.fetch(new Request(decisionPath), env, ctx)
  expect(page.status).toBe(200)
  expect(page.headers.get("cache-control")).toContain("no-store")
  expect(await page.text()).toContain("作業成果の確認")
  await DB.prepare(
    "UPDATE system_accounts SET status='suspended',token_version=1,updated_at=1 WHERE id=?1",
  )
    .bind(id)
    .run()
  expect((await call("/mcp", normal)).status).toBe(401)
  expect((await call("/connector", special)).status).toBe(401)
}, 30000)

test("道具の一覧はどのAccountにも同じで、設定で止めた機能の道具だけが消える", async () => {
  const { DB, id, env, issue } = await externalAccount()
  const token = await issue(audience)
  const call = async (settings: Partial<Environment>, method: string, params: object = {}) => {
    const response = await gateway.fetch(
      new Request(origin + "/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: "Bearer " + token,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
      { ...env, ...settings },
      ctx,
    )
    expect(response.status).toBe(200)
    const { result } = (await response.json()) as {
      result: {
        isError?: boolean
        content: { text: string }[]
        tools: { name: string }[]
      }
    }
    return result
  }
  const names = async (settings: Partial<Environment>) =>
    (await call(settings, "tools/list")).tools.map((tool) => tool.name)

  const leads = { ENABLED_OPT_IN_APPS: "lead" }
  const all = { ENABLED_OPT_IN_APPS: "all" }
  const offered = await names(leads)
  expect(offered).toContain("list_leads")
  expect(offered).toContain("list_review_cycles")
  expect(offered).toContain("list_accounts")
  expect(offered).not.toContain("list_campaigns")
  expect(await names(all)).toContain("list_campaigns")
  const withoutReviews = await names({ ...leads, DISABLED_DEFAULT_APPS: "review" })
  expect(withoutReviews).not.toContain("list_review_cycles")
  expect(withoutReviews).not.toContain("review_cycles_list")
  expect(withoutReviews).toContain("list_leads")
  expect(offered).toContain("review_cycles_list")
  expect(offered).not.toContain("campaign_records")

  // 一覧は共通。どちらの名前でも呼び出し時の権限と機能設定に従う。
  for (const name of ["list_accounts", "accounts_list"]) {
    const refused = await call(leads, "tools/call", { name, arguments: {} })
    expect(refused.isError).toBe(true)
    expect(refused.content[0]?.text).toContain("403")
  }
  await grantPermissions(DB, id, ["system:admin"])
  expect(await names(leads)).toEqual(offered)
  for (const name of ["list_accounts", "accounts_list"]) {
    const allowed = await call(leads, "tools/call", { name, arguments: {} })
    expect(allowed.isError ?? false).toBe(false)
  }
  for (const name of ["list_campaigns", "campaign_records"]) {
    const off = await call(leads, "tools/call", { name, arguments: {} })
    expect(off.isError).toBe(true)
    expect(off.content[0]?.text).toContain("not found")
  }
}, 30000)

test("預けたHTMLは、入口を通っても保存だけができる見出しで返し、ほかの応答は保存させない", async () => {
  const account = await externalAccount()
  const env: Environment = {
    ...account.env,
    ATTACHMENTS: new SystemAttachmentTestBucket() as unknown as R2Bucket,
    ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
    ATTACHMENT_SCAN_NOT_CONFIGURED: "true",
  }
  const authorization = "Bearer " + (await account.issue(audience))
  const uploaded = await gateway.fetch(
    new Request(
      ...createAttachmentUpload(
        origin + "/api/system/attachments",
        { name: "page (1)'*.html", type: "text/html", content: "<script>alert(1)</script>" },
        { authorization, origin },
      ),
    ),
    env,
    ctx,
  )
  expect(uploaded.status).toBe(201)
  expect(uploaded.headers.get("cache-control")).toBe("no-store")
  const { id } = (await uploaded.json()) as { id: string }
  const response = await gateway.fetch(
    new Request(origin + "/api/system/attachments/" + id, { headers: { authorization } }),
    env,
    ctx,
  )
  expect(response.status).toBe(200)
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/octet-stream",
    "content-disposition": "attachment; filename*=UTF-8''page%20%281%29%27%2A.html",
    "content-security-policy": "sandbox",
    "x-content-type-options": "nosniff",
    "cache-control": "private, no-store, no-transform",
    "x-attachment-content-type": "text/html",
  })
  expect(await response.text()).toBe("<script>alert(1)</script>")
}, 30000)

test("デバイス承認を経たCLIセッションをAPIとMCPで照合し、失効後は拒否する", async () => {
  const DB = await createLocalD1Database()
  const pepper = "local-test-only-password-pepper"
  const email = "you@example.com"
  const password = "test-only-example-password"
  const account = await bootstrapSystemRoot(DB, {
    email,
    password,
    passwordPepper: pepper,
    now: new Date(),
  })
  if (account instanceof Error || account.kind !== "created") {
    throw Error("bootstrap failed")
  }
  const env: Environment = {
    DB,
    API_ORIGIN: origin,
    ACCESS_MODE: "local",
    SIGN_IN_METHOD: "password",
    PEPPER_SECRET: pepper,
    BETTER_AUTH_SECRET: "test-only-session-secret-not-for-deployment",
    JWT_SECRET: "test-only-credential-for-gateway-test",
    AUDIT_HMAC_SECRET: "test-only-audit-key-for-gateway-test",
    COMPANY_TIME_ZONE: "Asia/Tokyo",
    WHISTLEBLOWING_CONTENT_KEYS: JSON.stringify({
      "1": btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
    }),
  }
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    gateway.fetch(
      new Request(origin + path, {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      env,
      ctx,
    )
  const request = await post("/api/auth/device/code", { client_id: "base-cli" })
  expect(request.status).toBe(200)
  const device = (await request.json()) as { user_code: string; device_code: string }
  const signIn = await post("/api/auth/sign-in/email", { email, password })
  expect(signIn.status).toBe(200)
  const cookie = signIn.headers
    .getSetCookie()
    .map((v) => v.split(";")[0])
    .join("; ")
  const verify = await gateway.fetch(
    new Request(origin + "/api/auth/device?user_code=" + encodeURIComponent(device.user_code), {
      headers: { cookie },
    }),
    env,
    ctx,
  )
  expect(verify.status).toBe(200)
  const approve = await post("/api/auth/device/approve", { userCode: device.user_code }, { cookie })
  expect(approve.status).toBe(200)
  const response = await post("/api/auth/device/token", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    client_id: "base-cli",
    device_code: device.device_code,
  })
  expect(response.status).toBe(200)
  const credentials = (await response.json()) as { access_token: string }
  const authorization = "Bearer " + credentials.access_token
  const list = { jsonrpc: "2.0", id: 2, method: "tools/list" }
  expect((await post("/mcp", list, { cookie })).status).toBe(401)
  expect((await post("/mcp", list, { authorization })).status).toBe(200)
  const read = () =>
    gateway.fetch(
      new Request(origin + "/api/system/accounts", { headers: { authorization } }),
      env,
      ctx,
    )
  const browserRead = () =>
    gateway.fetch(
      new Request(origin + "/api/system/accounts", {
        headers: { cookie, "sec-fetch-site": "same-origin" },
      }),
      env,
      ctx,
    )
  expect((await browserRead()).status).toBe(200)
  const direct = await read()
  expect(direct.status).toBe(200)
  const viaTool = await post(
    "/mcp",
    {
      ...list,
      method: "tools/call",
      params: { name: "request_foundation_api", arguments: { path: "/system/accounts" } },
    },
    { authorization },
  )
  const result = (await viaTool.json()) as { result: { content: { text: string }[] } }
  expect(JSON.parse(result.result.content[0].text)).toEqual(await direct.json())
  // 通報と相談の受け付けは、サインイン済みの資格を付けて送られても読まず、業務へ渡さない。
  const audited = async () =>
    (await DB.prepare("SELECT count(*) AS total FROM system_audit_events").first<{
      total: number
    }>())!.total
  const auditBefore = await audited()
  const submitted = await gateway.fetch(
    new Request(origin + "/api/compliance/whistleblowing-submissions", {
      method: "POST",
      headers: {
        origin,
        authorization,
        cookie,
        "content-type": "application/json",
        "idempotency-key": crypto.randomUUID(),
        "x-request-id": "external-request",
      },
      body: JSON.stringify({
        kind: "other",
        identity: { type: "anonymous" },
        relationship: null,
        subject: "Invented subject",
        body: "An invented account.",
        personnel_action_ids: [],
        sensitive_information_consent: false,
      }),
    }),
    { ...env, ENABLED_OPT_IN_APPS: "whistleblowing" },
    ctx,
  )
  expect(submitted.status).toBe(200)
  expect(submitted.headers.get("x-request-id")).toBeNull()
  const stored = JSON.stringify(
    (await DB.prepare("SELECT * FROM whistleblowing_reports").all()).results,
  )
  expect(stored).not.toContain(account.accountId)
  expect(await audited()).toBe(auditBefore)
  await DB.prepare(
    "UPDATE system_accounts SET status='suspended',token_version=token_version+1,updated_at=?1 WHERE id=?2",
  )
    .bind(Date.now(), account.accountId)
    .run()
  expect((await post("/mcp", list, { authorization })).status).toBe(401)
  expect((await browserRead()).status).toBe(401)
  expect((await read()).status).toBe(401)
}, 30000)
