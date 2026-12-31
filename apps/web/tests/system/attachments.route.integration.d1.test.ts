import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { setTimeout as delay } from "node:timers/promises"
import { execSql } from "@tests/system/exec-sql.test-support"
import { SignJWT } from "jose"
import { createSystemIdentityTestKey } from "@tests/system/create-system-identity-test-key.test-support"
import { describe, expect, onTestFinished, test, vi } from "vitest"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { systemFactory } from "@/api/http/system/system-factory"
import { GET } from "@/routes/system.attachments.$attachmentId"
import { POST } from "@/routes/system.attachments"
import { createAttachmentUpload } from "@tests/system/create-attachment-upload.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"
import { SystemAccessTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-access-token.adapter"

const now = new Date("2026-08-20T09:00:00.000Z")

const jwtSecret = "attachments-route-test-secret"

const requestId = "0c0f6a3d-5c0e-4b52-9a86-3d8f1f6b7a21"

type Fixture = Readonly<{
  db: D1Database
  afterObjectRead: (effect: () => Promise<void>) => void
  advanceClock: (milliseconds: number) => void
  request: (path: string, init?: RequestInit) => Promise<Response>
  upload: (headers: Readonly<Record<string, string>>, file?: typeof receipt) => Promise<Response>
  bucket: SystemAttachmentTestBucket
  tokenOf: (accountId: string) => Promise<string>
  sessionOf: (accountId: string) => Promise<Readonly<{ accessToken: string; rawToken: string }>>
  logout: (rawToken: string) => Promise<void>
  auditActions: (targetId: string) => Promise<ReadonlyArray<string>>
}>

async function createFixture(
  machineKind: "agent" | "service" | "connector" | null = null,
  external = false,
  externalTokenSeconds = 300,
): Promise<Fixture> {
  const db = await createLocalD1Database()
  const clock = { current: machineKind === null && !external ? now : new Date() }

  for (const accountId of [
    "4f810255-55d5-43c8-b43f-2df5e7bf5a3c",
    "cd2c4c4e-c038-4a89-8411-6f779077ac7e",
  ]) {
    await db
      .prepare(
        `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
         VALUES (?1, 'active', 0, ?2, ?2)`,
      )
      .bind(accountId, clock.current.getTime())
      .run()
  }

  if (machineKind !== null) {
    if (machineKind === "connector") {
      await db
        .prepare(`INSERT INTO system_connectors
        (id, key, name, direction, transport, status, revision, created_at, updated_at)
        VALUES ('6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15', 'test-connector', 'Test connector', 'bidirectional', 'api', 'active', 1, ?1, ?1)`)
        .bind(clock.current.getTime())
        .run()
    }
    await db
      .prepare(`INSERT INTO system_principals
      (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
      VALUES ('f198534a-16c4-4f9b-8359-9a8b4b474f09', '4f810255-55d5-43c8-b43f-2df5e7bf5a3c', ?1, 'Test machine', ?2, 1, ?3, ?3)`)
      .bind(
        machineKind,
        machineKind === "connector" ? "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15" : null,
        clock.current.getTime(),
      )
      .run()
    await db
      .prepare(`INSERT INTO system_machine_credentials
      (id, principal_id, name, secret_hash, status, created_at, updated_at, last_used_at)
      VALUES ('f8b52809-c05c-4f1e-9219-7113b325d70c', 'f198534a-16c4-4f9b-8359-9a8b4b474f09', 'Test credential', ?1, 'active', ?2, ?2, ?2)`)
      .bind("a".repeat(64), clock.current.getTime())
      .run()
  }

  const externalKey = external ? await createSystemIdentityTestKey("attachment-external-key") : null
  if (external) {
    await db
      .prepare(`INSERT INTO system_identity_bindings
      (id,account_id,provider,subject,created_at,activated_at,revoked_at)
      VALUES ('91ad8cd2-a9b3-40ad-a5fa-a3546a76df4e','4f810255-55d5-43c8-b43f-2df5e7bf5a3c','oidc','91ad8cd2-a9b3-40ad-a5fa-a3546a76df4e',0,0,NULL)`)
      .run()
  }
  const bucket = new SystemAttachmentTestBucket()
  const readEffects: Array<() => Promise<void>> = []
  const getObject = bucket.get.bind(bucket)
  bucket.get = async (key, options) => {
    const object = await getObject(key, options)
    for (const effect of readEffects) {
      await effect()
    }
    return object
  }

  const app = systemFactory
    .createApp()
    .use("*", systemDatabaseMiddleware)
    .use("*", async (context, next) => {
      context.set("now", () => clock.current)
      context.set("auditContext", {
        requestId,
        clientName: "api",
        clientIp: null,
        externalRequestId: null,
      })
      await next()
    })
    .post("/attachments", ...POST)
    .get("/attachments/:attachmentId", ...GET)

  const applications = createSystemSessionApplications({
    context: { env: { DB: db } },
    jwtSecret,
    sessionTtlMilliseconds: 604_800_000,
  })

  const sessionOf = async (accountId: string) => {
    // access token の検証は実時計で行われるため、発行も実時刻にそろえる
    const issuance = await applications.issue.execute({
      accountId: new AccountIdValue({ value: accountId }).value,
      tokenVersion: 0,
      now: new Date(),
      auditContext: { authorizationJson: null, metadataJson: null },
    })

    if (issuance instanceof Error || issuance.kind === "rejected") {
      throw new Error("テスト用トークンを発行できません")
    }

    return { accessToken: issuance.accessToken, rawToken: issuance.rawToken }
  }

  const request = async (path: string, init?: RequestInit) =>
    app.request(path, init, {
      DB: db,
      JWT_SECRET: jwtSecret,
      IDENTITY_ACCESS_TOKEN_ISSUER: "https://identity.example.com",
      IDENTITY_ACCESS_TOKEN_AUDIENCE: "https://api.example.com",
      IDENTITY_JWKS: externalKey?.jwks,
      ATTACHMENTS: bucket as unknown as R2Bucket,
      ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
      ATTACHMENT_SCAN_NOT_CONFIGURED: "true",
    })

  return {
    db,
    afterObjectRead: (effect) => readEffects.push(effect),
    advanceClock: (milliseconds) => {
      clock.current = new Date(clock.current.getTime() + milliseconds)
    },
    bucket,
    auditActions: async (targetId) => {
      const rows = await db
        .prepare(
          `SELECT action FROM system_audit_events WHERE target_type = 'attachment' AND target_id = ?1`,
        )
        .bind(targetId)
        .all<{ action: string }>()

      return (rows.results ?? []).map((row) => row.action)
    },
    request,
    upload: async (headers, file = receipt) =>
      request(...createAttachmentUpload("/attachments", file, headers)),
    tokenOf: async (accountId) => {
      if (externalKey !== null) {
        const issuedAt = Math.floor(clock.current.getTime() / 1000)
        return new SignJWT({
          email: "you@example.com",
          email_verified: true,
          name: "Test owner",
          client_id: "test-client",
          scope: "openid",
        })
          .setProtectedHeader({ alg: "EdDSA", typ: "at+jwt", kid: externalKey.keyId })
          .setIssuer("https://identity.example.com")
          .setAudience("https://api.example.com")
          .setSubject("91ad8cd2-a9b3-40ad-a5fa-a3546a76df4e")
          .setJti(crypto.randomUUID())
          .setIssuedAt(issuedAt)
          .setExpirationTime(issuedAt + externalTokenSeconds)
          .sign(externalKey.signingKey)
      }
      if (machineKind !== null && accountId === "4f810255-55d5-43c8-b43f-2df5e7bf5a3c") {
        const token = await new SystemAccessTokenAdapter(createContext(db)).issue({
          accountId: new AccountIdValue({ value: accountId }).value,
          tokenVersion: 0,
          machineCredentialId: "f8b52809-c05c-4f1e-9219-7113b325d70c",
          secret: jwtSecret,
          now: clock.current,
        })
        if (token instanceof Error) {
          throw token
        }
        return token
      }
      return (await sessionOf(accountId)).accessToken
    },
    sessionOf,
    logout: async (rawToken) => {
      // Session は実時刻で発行しているため、失効も実時刻で記録する
      await applications.revoke.execute({ rawToken, now: new Date() })
    },
  }
}

type CreatedAttachment = Readonly<{
  id: string
  status: string
  file_name: string
}>

async function createdBody(response: Response): Promise<CreatedAttachment> {
  const body = await response.json()

  if (typeof body !== "object" || body === null) {
    throw new Error("応答が object ではありません")
  }

  const record: Record<string, unknown> = { ...body }

  if (typeof record.id !== "string") {
    throw new Error("id がありません")
  }

  return {
    id: record.id,
    status: String(record.status),
    file_name: String(record.file_name),
  }
}

const receipt = { name: "領収書.pdf", type: "application/pdf", content: "%PDF-1.7 領収書" }

describe("POST /attachments", () => {
  test("認証済みなら添付を預けられ、暗号文だけが保管される", async () => {
    const fixture = await createFixture()

    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")

    const response = await fixture.upload({ authorization: `Bearer ${token}` })

    expect(response.status).toBe(201)

    const body = await createdBody(response)

    expect(body.status).toBe("pending")
    expect(body.file_name).toBe("領収書.pdf")
    expect(typeof body.id).toBe("string")

    const stored = fixture.bucket.storedBytes(`att/${body.id}`)

    if (stored === null) {
      throw new Error("本体が無い")
    }

    expect(new TextDecoder().decode(stored)).not.toContain("領収書")
  })

  test.each(["INSERT", "UPDATE"] as const)(
    "予約または確定の %s 中に資格が変わったら書き戻しを取り消す",
    async (event) => {
      const fixture = await createFixture()
      const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
      await execSql(
        fixture.db,
        `CREATE TRIGGER revoke_during_upload AFTER ${event} ON system_attachments
       BEGIN UPDATE system_accounts SET token_version = token_version + 1; END;`,
      )
      const response = await fixture.upload({ authorization: `Bearer ${token}` })
      expect(response.status).toBe(401)
      expect(
        await fixture.db.prepare("SELECT status FROM system_attachments").first("status"),
      ).toBe(event === "INSERT" ? null : "uploading")
      expect(fixture.bucket.size()).toBe(event === "INSERT" ? 0 : 1)
    },
  )

  test("本体を書き終えた直後にログアウトすると予約を確定できない", async () => {
    const fixture = await createFixture()
    const session = await fixture.sessionOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const original = fixture.bucket.put.bind(fixture.bucket)
    fixture.bucket.put = async (...args) => {
      const stored = await original(...args)
      await fixture.logout(session.rawToken)
      return stored
    }
    const response = await fixture.upload({ authorization: `Bearer ${session.accessToken}` })
    expect(response.status).toBe(401)
    expect(await fixture.db.prepare("SELECT status FROM system_attachments").first("status")).toBe(
      "uploading",
    )
  })

  test("未認証は拒否する", async () => {
    const fixture = await createFixture()

    const response = await fixture.upload({})

    expect(response.status).toBe(401)
    expect(fixture.bucket.size()).toBe(0)
  })

  test("種類の書式が崩れた申告を拒否する", async () => {
    const fixture = await createFixture()

    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")

    const response = await fixture.upload(
      { authorization: `Bearer ${token}` },
      { ...receipt, name: "receipt.pdf", type: "not a media type" },
    )

    expect(response.status).toBe(400)
    expect(fixture.bucket.size()).toBe(0)
  })

  test("ファイル名の無い要求を拒否する", async () => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const response = await fixture.request("/attachments", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-length": "4" },
      body: "text",
    })

    expect(response.status).toBe(400)
    expect(fixture.bucket.size()).toBe(0)
  })

  test("大きさの見出しの無い要求は、本体を読まずに411で断る", async () => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const response = await fixture.request("/attachments?file_name=receipt.pdf", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: "text",
    })

    expect(response.status).toBe(411)
    expect(fixture.bucket.size()).toBe(0)
  })

  test("届いた量が見出しの大きさと違えば400で断り、預からない", async () => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")

    for (const length of ["3", "5", "0", "x"]) {
      const response = await fixture.request("/attachments?file_name=receipt.pdf", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-length": length },
        body: "text",
      })

      expect(response.status).toBe(400)
    }

    expect(fixture.bucket.size()).toBe(0)
  })
})

describe("GET /attachments/:attachmentId", () => {
  const machineKinds: ReadonlyArray<"agent" | "service" | "connector"> = [
    "agent",
    "service",
    "connector",
  ]
  test.each([...machineKinds])("有効な%sも本人の添付を読める", async (kind) => {
    const fixture = await createFixture(kind)
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload({ authorization: `Bearer ${token}` })
    expect(created.status).toBe(201)
    const body = await createdBody(created)
    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(response.status).toBe(200)
    expect(await response.text()).toContain("領収書")
    const audit = await fixture.db
      .prepare(`SELECT authorization_json, metadata_json FROM system_audit_events
      WHERE action = 'attachment.read' AND target_id = ?1`)
      .bind(body.id)
      .first<{ authorization_json: string; metadata_json: string }>()
    expect(JSON.parse(audit?.authorization_json ?? "null")).toEqual({
      policy: "owner-unlinked",
      accountId: "4f810255-55d5-43c8-b43f-2df5e7bf5a3c",
      tokenVersion: 0,
      machineCredentialId: "f8b52809-c05c-4f1e-9219-7113b325d70c",
    })
    expect(JSON.parse(audit?.metadata_json ?? "null")).toEqual({
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      byteSize: new TextEncoder().encode("%PDF-1.7 領収書").byteLength,
      requestId: expect.any(String),
    })
  })

  test("期限を持つ機械資格も期限前なら本人の添付を読める", async () => {
    const fixture = await createFixture("agent")
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload({ authorization: `Bearer ${token}` })
    const body = await createdBody(created)
    await fixture.db
      .prepare("UPDATE system_machine_credentials SET expires_at = ?1")
      .bind(Date.now() + 60_000)
      .run()
    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(response.status).toBe(200)
    expect(await response.text()).toContain("領収書")
    expect(await fixture.auditActions(body.id)).toContain("attachment.read")
  })

  test.each([...machineKinds])(
    "本体取得中に%sの資格が期限切れになったら平文と監査を残さない",
    async (kind) => {
      const fixture = await createFixture(kind)
      const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
      const created = await fixture.upload({ authorization: `Bearer ${token}` })
      expect(created.status).toBe(201)
      const body = await createdBody(created)
      const expiresAt = Date.now() + 1000
      await fixture.db
        .prepare("UPDATE system_machine_credentials SET expires_at = ?1")
        .bind(expiresAt)
        .run()
      // 本体を読んだ後、返す前に期限をまたぐ。DBの時計は実時計のまま使う。
      fixture.afterObjectRead(async () => {
        await delay(Math.max(0, expiresAt - Date.now()) + 30)
      })

      const response = await fixture.request(`/attachments/${body.id}`, {
        headers: { authorization: `Bearer ${token}` },
      })
      expect(response.status).toBe(401)
      expect(await response.text()).not.toContain("領収書")
      expect(await fixture.auditActions(body.id)).toEqual([])
    },
  )

  test.each(["revoked", "connector-disabled"])(
    "本体取得中の機械認証変更%sで開示を拒否する",
    async (change) => {
      const fixture = await createFixture(change === "connector-disabled" ? "connector" : "agent")
      const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
      const created = await fixture.upload({ authorization: `Bearer ${token}` })
      expect(created.status).toBe(201)
      const body = await createdBody(created)
      fixture.afterObjectRead(async () => {
        if (change === "revoked") {
          await execSql(
            fixture.db,
            `UPDATE system_machine_credentials SET status = 'revoked', revoked_at = updated_at
          WHERE id = 'f8b52809-c05c-4f1e-9219-7113b325d70c'`,
          )
        }
        if (change === "connector-disabled") {
          await execSql(
            fixture.db,
            `UPDATE system_connectors SET status = 'disabled', revision = revision + 1
          WHERE id = '6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15'`,
          )
        }
      })

      const response = await fixture.request(`/attachments/${body.id}`, {
        headers: { authorization: `Bearer ${token}` },
      })
      expect(response.status).toBe(401)
      expect(await response.text()).not.toContain("領収書")
      expect(await fixture.auditActions(body.id)).toEqual([])
    },
  )

  test.each(["ABORT", "IGNORE"])("閲覧監査のINSERTが%sなら平文を返さない", async (failure) => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload({ authorization: `Bearer ${token}` })
    const body = await createdBody(created)
    await execSql(
      fixture.db,
      `CREATE TRIGGER reject_attachment_read_audit
      BEFORE INSERT ON system_audit_events WHEN NEW.action = 'attachment.read'
      BEGIN SELECT RAISE(${failure === "ABORT" ? "ABORT, 'test_audit_failure'" : "IGNORE"}); END;`,
    )

    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain("領収書")
    expect(await fixture.auditActions(body.id)).toEqual([])
  })

  test.each([
    ["業務へ紐付いた", "status = 'linked', linked_at = 1"],
    ["消去された", "status = 'erased', wrapped_dek = NULL, wrapped_dek_iv = NULL, erased_at = 1"],
    ["所有者が変わった", "owner_account_id = 'cd2c4c4e-c038-4a89-8411-6f779077ac7e'"],
    ["名前が変わった", "file_name = 'changed.pdf'"],
    ["内容digestが変わった", "plaintext_sha256 = 'changed'"],
    ["容量が変わった", "byte_size = byte_size + 1"],
    ["鍵が変わった", "wrapped_dek = 'changed'"],
  ])("本体取得中に%s添付は開示しない", async (_name, changes) => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload({ authorization: `Bearer ${token}` })
    const body = await createdBody(created)
    fixture.afterObjectRead(async () => {
      await fixture.db
        .prepare(`UPDATE system_attachments SET ${changes} WHERE id = ?1`)
        .bind(body.id)
        .run()
    })

    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain("領収書")
    expect(await fixture.auditActions(body.id)).toEqual([])
  })

  test.each([
    ["無効化", "status = 'suspended', token_version = token_version + 1"],
    ["トークン失効", "token_version = token_version + 1"],
  ])("本体取得中にAccountが%sされたら開示しない", async (_name, changes) => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload({ authorization: `Bearer ${token}` })
    const body = await createdBody(created)
    fixture.afterObjectRead(async () => {
      await execSql(
        fixture.db,
        `UPDATE system_accounts SET ${changes} WHERE id = '4f810255-55d5-43c8-b43f-2df5e7bf5a3c'`,
      )
    })

    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(401)
    expect(await response.text()).not.toContain("領収書")
    expect(await fixture.auditActions(body.id)).toEqual([])
  })

  test("監査保存と最終検査の間で紐付いた場合は監査も巻き戻す", async () => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload({ authorization: `Bearer ${token}` })
    const body = await createdBody(created)
    await execSql(
      fixture.db,
      `CREATE TRIGGER link_during_attachment_read_audit
      AFTER INSERT ON system_audit_events WHEN NEW.action = 'attachment.read'
      BEGIN UPDATE system_attachments SET status = 'linked', linked_at = NEW.occurred_at
        WHERE id = NEW.target_id; END;`,
    )

    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain("領収書")
    expect(await fixture.auditActions(body.id)).toEqual([])
    expect(
      await fixture.db
        .prepare("SELECT status FROM system_attachments WHERE id = ?1")
        .bind(body.id)
        .first<string>("status"),
    ).toBe("pending")
  })

  test("監査保存中にトークンが失効した場合も全体を巻き戻す", async () => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload({ authorization: `Bearer ${token}` })
    const body = await createdBody(created)
    await execSql(
      fixture.db,
      `CREATE TRIGGER revoke_during_attachment_read_audit
      AFTER INSERT ON system_audit_events WHEN NEW.action = 'attachment.read'
      BEGIN UPDATE system_accounts SET token_version = token_version + 1
        WHERE id = NEW.actor_account_id; END;`,
    )

    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(401)
    expect(await response.text()).not.toContain("領収書")
    expect(await fixture.auditActions(body.id)).toEqual([])
    expect(
      await fixture.db
        .prepare(
          "SELECT token_version FROM system_accounts WHERE id = '4f810255-55d5-43c8-b43f-2df5e7bf5a3c'",
        )
        .first<number>("token_version"),
    ).toBe(0)
  })

  test("本体取得中に同じSessionがログアウトしたら開示しない", async () => {
    const fixture = await createFixture()
    const session = await fixture.sessionOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const headers = { authorization: `Bearer ${session.accessToken}` }
    const created = await fixture.upload(headers)
    expect(created.status).toBe(201)
    const body = await createdBody(created)
    fixture.afterObjectRead(async () => {
      await fixture.logout(session.rawToken)
    })
    const closed = vi.spyOn(ReadableStreamBYOBReader.prototype, "cancel")
    onTestFinished(() => closed.mockRestore())

    const response = await fixture.request(`/attachments/${body.id}`, { headers })

    expect(response.status).toBe(401)
    expect(await response.text()).not.toContain("領収書")
    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce())
    expect(await fixture.auditActions(body.id)).toEqual([])
    expect(
      await fixture.db
        .prepare(
          "SELECT count(*) AS active FROM system_sessions WHERE account_id = '4f810255-55d5-43c8-b43f-2df5e7bf5a3c' AND revoked_at IS NULL",
        )
        .first<number>("active"),
    ).toBe(0)
  })

  test("別のSessionがログアウトしても取得中の添付は開示する", async () => {
    const fixture = await createFixture()
    const session = await fixture.sessionOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const other = await fixture.sessionOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const headers = { authorization: `Bearer ${session.accessToken}` }
    const created = await fixture.upload(headers)
    const body = await createdBody(created)
    fixture.afterObjectRead(async () => {
      await fixture.logout(other.rawToken)
    })

    const response = await fixture.request(`/attachments/${body.id}`, { headers })

    expect(response.status).toBe(200)
    expect(await response.text()).toContain("領収書")
    expect(await fixture.auditActions(body.id)).toEqual(["attachment.read"])
  })

  test("ログアウトした後に始めた取得は入口で拒否する", async () => {
    const fixture = await createFixture()
    const session = await fixture.sessionOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const headers = { authorization: `Bearer ${session.accessToken}` }
    const created = await fixture.upload(headers)
    const body = await createdBody(created)
    await fixture.logout(session.rawToken)
    // 入口の検査は要求時刻より後の失効だけを数えるため、時計をログアウト後へ進める
    fixture.advanceClock(Date.now() - now.getTime() + 1000)

    const response = await fixture.request(`/attachments/${body.id}`, { headers })

    expect(response.status).toBe(401)
    expect(await response.text()).not.toContain("領収書")
    expect(await fixture.auditActions(body.id)).toEqual([])
  })

  test("保存された容量が本体と異なる場合は開示しない", async () => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload({ authorization: `Bearer ${token}` })
    const body = await createdBody(created)
    await fixture.db
      .prepare("UPDATE system_attachments SET byte_size = byte_size + 1 WHERE id = ?1")
      .bind(body.id)
      .run()

    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain("領収書")
    expect(await fixture.auditActions(body.id)).toEqual([])
  })

  test("預けた本人は紐づけ前の添付を取り出せる", async () => {
    const fixture = await createFixture()

    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")

    const created = await fixture.upload({ authorization: `Bearer ${token}` })

    const body = await createdBody(created)

    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(200)
    expect(response.headers.get("x-attachment-content-type")).toBe("application/pdf")
    expect(await response.text()).toContain("領収書")
  })

  test.each([
    ["ページ.html", "text/html", "<!doctype html><script>document.title = 'ran'</script>"],
    [
      "図.svg",
      "image/svg+xml",
      `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
    ],
    ["道具.exe", "application/octet-stream", "MZ"],
    ["種類の無い物", "", "plain"],
  ])("%sも預かり、画面の中で動かない見出しで返す", async (fileName, type, content) => {
    const fixture = await createFixture()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const created = await fixture.upload(
      { authorization: `Bearer ${token}` },
      { name: fileName, type, content },
    )

    expect(created.status).toBe(201)

    const response = await fixture.request(`/attachments/${(await createdBody(created)).id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(200)
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "content-security-policy": "sandbox",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store, no-transform",
      "content-length": String(new TextEncoder().encode(content).byteLength),
      "x-attachment-content-type": type === "" ? "application/octet-stream" : type,
    })
    expect(await response.text()).toBe(content)
  })

  test("範囲を指定すると、その分だけを206で返し、監査にも範囲を残す", async () => {
    const fixture = await createFixture()
    const headers = {
      authorization: `Bearer ${await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")}`,
    }
    const { id } = await createdBody(
      await fixture.upload(headers, { ...receipt, content: "0123456789" }),
    )

    const part = await fixture.request(`/attachments/${id}`, {
      headers: { ...headers, range: "bytes=2-5" },
    })

    expect(part.status).toBe(206)
    expect(Object.fromEntries(part.headers)).toMatchObject({
      "accept-ranges": "bytes",
      "content-range": "bytes 2-5/10",
      "content-length": "4",
      "content-type": "application/octet-stream",
      "content-security-policy": "sandbox",
      "x-content-type-options": "nosniff",
    })
    expect(await part.text()).toBe("2345")

    // 読めない指定は、無いものとして全部を返す。
    const whole = await fixture.request(`/attachments/${id}`, {
      headers: { ...headers, range: "bytes=0-1,4-5" },
    })

    expect(whole.status).toBe(200)
    expect(whole.headers.get("accept-ranges")).toBe("bytes")
    expect(whole.headers.has("content-range")).toBe(false)
    expect(await whole.text()).toBe("0123456789")

    // 本体に重ならない範囲は断り、読んだことにしない。
    const outside = await fixture.request(`/attachments/${id}`, {
      headers: { ...headers, range: "bytes=10-" },
    })

    expect(outside.status).toBe(416)

    const audits = await fixture.db
      .prepare(
        `SELECT json_extract(metadata_json, '$.range') AS range FROM system_audit_events
         WHERE action = 'attachment.read' AND target_id = ?1 ORDER BY rowid`,
      )
      .bind(id)
      .all()

    expect(audits.results).toEqual([{ range: "bytes 2-5/10" }, { range: null }])
  })

  test("返している途中で壊れていると分かったら、応答を失敗させて記録に残す", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    onTestFinished(() => log.mockRestore())
    const fixture = await createFixture()
    const headers = {
      authorization: `Bearer ${await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")}`,
    }
    const { id } = await createdBody(
      await fixture.upload(headers, { ...receipt, content: "a".repeat(1024 * 1024 + 1) }),
    )
    const stored = fixture.bucket.storedBytes(`att/${id}`)

    if (stored === null) {
      throw new Error("本体が無い")
    }

    // 二つ目のかたまりの、最後の1バイト。
    stored.set([(stored.at(-1) ?? 0) ^ 1], stored.byteLength - 1)

    const response = await fixture.request(`/attachments/${id}`, { headers })

    expect(response.status).toBe(200)
    await expect(response.arrayBuffer()).rejects.toMatchObject({
      code: "attachment_decrypt_failed",
    })
    await vi.waitFor(() => expect(log).toHaveBeenCalledOnce())
    expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toEqual({
      event: "system_attachment_response_failed",
      attachment_id: id,
      request_id: requestId,
      error: "attachment_decrypt_failed",
    })
  })

  test("本体を書き終えていない添付は、預けた本人にも返さない", async () => {
    const fixture = await createFixture()
    const headers = {
      authorization: `Bearer ${await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")}`,
    }
    const { id } = await createdBody(await fixture.upload(headers))
    await fixture.db
      .prepare("UPDATE system_attachments SET status = 'uploading' WHERE id = ?1")
      .bind(id)
      .run()

    expect((await fixture.request(`/attachments/${id}`, { headers })).status).toBe(404)
    expect(await fixture.auditActions(id)).toEqual([])
  })

  test("他人の添付は見えない", async () => {
    const fixture = await createFixture()

    const ownerToken = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")

    const created = await fixture.upload({ authorization: `Bearer ${ownerToken}` })

    const body = await createdBody(created)

    const otherToken = await fixture.tokenOf("cd2c4c4e-c038-4a89-8411-6f779077ac7e")

    const response = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${otherToken}` },
    })

    expect(response.status).toBe(404)
  })

  test("取り出しを監査に記録する", async () => {
    const fixture = await createFixture()

    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")

    const created = await fixture.upload({ authorization: `Bearer ${token}` })

    const body = await createdBody(created)

    expect(await fixture.auditActions(body.id)).toEqual([])

    const download = await fixture.request(`/attachments/${body.id}`, {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(download.status).toBe(200)
    expect(await fixture.auditActions(body.id)).toEqual(["attachment.read"])
  })

  test("存在しない添付は 404", async () => {
    const fixture = await createFixture()

    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")

    const response = await fixture.request("/attachments/00000000-0000-4000-8000-000000000000", {
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(404)
  })
})

test.each([
  [
    "同じ資格がもう一度使われて",
    "UPDATE system_machine_credentials SET last_used_at = last_used_at + 1, updated_at = updated_at + 1",
  ],
  [
    "関係の無い権限が付いて",
    `INSERT INTO system_role_bindings (id, account_id, role_id, created_at)
     SELECT id, '4f810255-55d5-43c8-b43f-2df5e7bf5a3c', id, 0 FROM system_iam_roles
     WHERE id NOT IN (SELECT role_id FROM system_role_bindings) ORDER BY id LIMIT 1`,
  ],
  [
    "主体の名前が変わって",
    "UPDATE system_principals SET name = 'Renamed', revision = revision + 1, updated_at = updated_at + 1",
  ],
])("本体を読み書きする間に%sも、自分の添付を預けて取り出せる", async (_change, statement) => {
  const fixture = await createFixture("agent")
  const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
  const headers = { authorization: `Bearer ${token}` }
  const changed: Array<number> = []
  const change = async () => {
    const result = await fixture.db.prepare(statement).run()
    changed.push(result.meta.changes)
  }
  const putObject = fixture.bucket.put.bind(fixture.bucket)
  fixture.bucket.put = async (...input) => {
    const object = await putObject(...input)
    await change()
    return object
  }
  fixture.afterObjectRead(change)

  const created = await fixture.upload(headers)
  expect(created.status).toBe(201)
  const body = await createdBody(created)
  const response = await fixture.request(`/attachments/${body.id}`, { headers })

  expect(response.status).toBe(200)
  expect(await response.text()).toContain("領収書")
  expect(await fixture.auditActions(body.id)).toEqual(["attachment.read"])
  expect(changed).toEqual([1, 1])
})

for (const change of ["none", "revoked", "expired"] as const) {
  test(`外部tokenの添付取得は認証の変化を開示直前に検査する: ${change}`, async () => {
    const fixture = await createFixture(null, true, change === "expired" ? 2 : 300)
    const issuedAt = Date.now()
    const token = await fixture.tokenOf("4f810255-55d5-43c8-b43f-2df5e7bf5a3c")
    const headers = { authorization: `Bearer ${token}` }
    const created = await fixture.upload(headers)
    expect(created.status).toBe(201)
    const body = await createdBody(created)
    fixture.afterObjectRead(async () => {
      if (change === "revoked") {
        await fixture.db
          .prepare(
            "UPDATE system_identity_bindings SET revoked_at=?1 WHERE id='91ad8cd2-a9b3-40ad-a5fa-a3546a76df4e'",
          )
          .bind(Date.now())
          .run()
      }
      if (change === "expired") {
        // 期限はDBの実時計で確かめるので、本当に過ぎるまで待つ。
        await delay(Math.max(0, issuedAt + 2_000 - Date.now()) + 30)
      }
    })
    const response = await fixture.request(`/attachments/${body.id}`, { headers })
    expect(response.status).toBe(change === "none" ? 200 : 401)
    expect(await fixture.auditActions(body.id)).toEqual(
      change === "none" ? ["attachment.read"] : [],
    )
    if (change !== "none") {
      expect(await response.text()).not.toContain("領収書")
    }
  })
}
