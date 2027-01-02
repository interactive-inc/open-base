import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { describe, expect, vi, test } from "vitest"
import { storeTestAttachment } from "@tests/system/store-test-attachment.test-support"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { handleApiError } from "@/api/error-response/handle-api-error"
import { systemFactory } from "@/api/http/system/system-factory"
import { POST } from "@/routes/system.attachments.purge-unlinked"
import { runScheduledAttachmentPurge } from "@/api/scheduled/run-attachment-purge"
import { loseResponses } from "@tests/system/lose-responses.test-support"
import { AttachmentPurgeError } from "@open-base/core/attachment/attachment/application/errors"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"

class PurgeTestBucket extends SystemAttachmentTestBucket {
  beforeDelete: (() => Promise<void>) | undefined
  failDelete: boolean | ((key: string) => boolean) = false

  override async delete(key: string): Promise<void> {
    await this.beforeDelete?.()

    if (typeof this.failDelete === "function" ? this.failDelete(key) : this.failDelete) {
      throw new Error("test storage deletion failure")
    }

    await super.delete(key)
  }
}

const jwtSecret = "attachments-purge-route-test-secret"

const uploadedAt = new Date("2026-08-19T09:00:00.000Z")

/** アップロードから 24 時間以上あとの実行時刻。 */
const purgeAt = new Date("2026-08-21T09:00:00.000Z")

type Fixture = Readonly<{
  request: (path: string, init?: RequestInit) => Promise<Response>
  bucket: PurgeTestBucket
  db: D1Database
  attachments: AttachmentRepository
  tokenOf: (accountId: string) => Promise<string>
  storePending: () => Promise<string>
  link: (id: string) => Promise<void>
}>

async function createFixture(options: { storageConfigured?: boolean } = {}): Promise<Fixture> {
  const db = await createLocalD1Database()

  for (const accountId of [
    "3bca86aa-5332-4a10-bacb-a2b82d961613",
    "054361de-dcc9-4d31-9703-2a1237a8b6dd",
  ]) {
    await db
      .prepare(
        `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
         VALUES (?1, 'active', 0, ?2, ?2)`,
      )
      .bind(accountId, uploadedAt.getTime())
      .run()
  }

  await db
    .prepare(
      `INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at)
       VALUES ('be72ba18-7abe-47f1-8371-b41cff620297', 'system:root', 'managed', 'System root', ?1, ?1)`,
    )
    .bind(uploadedAt.getTime())
    .run()

  await db
    .prepare(
      `INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES ('be72ba18-7abe-47f1-8371-b41cff620297', 'system:admin')`,
    )
    .run()

  await db
    .prepare(
      `INSERT INTO system_role_bindings (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
       VALUES ('09ef108e-50f8-4909-8969-532bd57c6cc9', '3bca86aa-5332-4a10-bacb-a2b82d961613', 'be72ba18-7abe-47f1-8371-b41cff620297', NULL, NULL, ?1, NULL)`,
    )
    .bind(uploadedAt.getTime())
    .run()

  const bucket = new PurgeTestBucket()

  const app = systemFactory
    .createApp()
    .use("*", systemDatabaseMiddleware)
    .use("*", async (context, next) => {
      context.set("now", () => purgeAt)
      await next()
    })
    .post("/system/attachments/purge-unlinked", ...POST)
    .onError(handleApiError)

  const applications = createSystemSessionApplications({
    context: { env: { DB: db } },
    jwtSecret,
    sessionTtlMilliseconds: 604_800_000,
  })

  return {
    bucket,
    db,
    attachments: new AttachmentRepository(createContext(db)),
    request: async (path, init) =>
      app.request(path, init, {
        DB: db,
        JWT_SECRET: jwtSecret,
        ATTACHMENTS:
          options.storageConfigured === false ? undefined : (bucket as unknown as R2Bucket),
        ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
        ATTACHMENT_SCAN_NOT_CONFIGURED: "true",
      }),
    tokenOf: async (accountId) => {
      const issuance = await applications.issue.execute({
        accountId: new AccountIdValue({ value: accountId }).value,
        tokenVersion: 0,
        now: new Date(),
        auditContext: { authorizationJson: null, metadataJson: null },
      })

      if (issuance instanceof Error || issuance.kind === "rejected") {
        throw new Error("テスト用トークンを発行できません")
      }

      return issuance.accessToken
    },
    link: async (id) => {
      const prepared = await new SystemAttachmentEvidence(createContext(db)).prepare({
        attachmentIds: [id],
        ownerAccountId: "054361de-dcc9-4d31-9703-2a1237a8b6dd",
        linkedAttachmentIds: new Set(),
        at: purgeAt,
      })
      if (prepared instanceof Error) {
        throw prepared
      }
      await db.batch([...prepared.guards, ...prepared.effects])
    },
    storePending: async () => {
      const stored = await storeTestAttachment(createContext(db), {
        storage: {
          env: {
            ATTACHMENTS: bucket as unknown as R2Bucket,
            ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
            ATTACHMENT_SCAN_NOT_CONFIGURED: "true",
          },
        },
        ownerAccountId: "054361de-dcc9-4d31-9703-2a1237a8b6dd",
        fileName: "領収書.pdf",
        contentType: "application/pdf",
        content: new TextEncoder().encode("%PDF-1.7 領収書"),
        now: uploadedAt,
      })

      if (stored instanceof Error) {
        throw stored
      }
      return stored.id
    },
  }
}

/**
 * ルートハンドラが素の Response を返す経路では Hono が JSON schema を推論できず、
 * `response.json()` の戻り値が undefined 型になる。実際の body は実行時に組み立てられる。
 * handle-api-error.test.ts と同じ形で unknown として読み、比較は toEqual に委ねる。
 */
async function responseJson(response: Response): Promise<unknown> {
  return response.json()
}

describe("POST /system/attachments/purge-unlinked", () => {
  test("削除開始後に確定する証拠の紐付けを業務保存ごと拒否する", async () => {
    const fixture = await createFixture()
    const id = await fixture.storePending()
    await fixture.db.prepare("CREATE TABLE test_business_records (id TEXT PRIMARY KEY)").run()
    const prepared = await new SystemAttachmentEvidence(createContext(fixture.db)).prepare({
      attachmentIds: [id],
      ownerAccountId: "054361de-dcc9-4d31-9703-2a1237a8b6dd",
      linkedAttachmentIds: new Set(),
      at: purgeAt,
    })
    if (prepared instanceof Error) {
      throw prepared
    }
    let result: unknown
    fixture.bucket.beforeDelete = async () => {
      result = await fixture.db
        .batch([
          fixture.db.prepare("INSERT INTO test_business_records VALUES ('business')"),
          ...prepared.guards,
          ...prepared.effects,
        ])
        .catch((cause: unknown) => cause)
    }
    const response = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers: {
        authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
      },
    })
    expect(response.status).toBe(200)
    expect(result).toBeInstanceOf(Error)
    expect(await fixture.db.prepare("SELECT * FROM test_business_records").first()).toBeNull()
    expect(await fixture.attachments.findById(id)).toBeNull()
    expect(fixture.bucket.size()).toBe(0)
  })

  test("候補走査後に紐付いた添付の本体は削除しない", async () => {
    const fixture = await createFixture()
    const id = await fixture.storePending()
    const original = fixture.attachments.findStaleUnlinked.bind(fixture.attachments)
    const scan = vi
      .spyOn(AttachmentRepository.prototype, "findStaleUnlinked")
      .mockImplementation(async (threshold, limit, now) => {
        const rows = await original(threshold, limit, now)
        await fixture.link(id)
        return rows
      })
    try {
      const response = await fixture.request("/system/attachments/purge-unlinked", {
        method: "POST",
        headers: {
          authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
        },
      })
      expect(response.status).toBe(200)
      expect(await responseJson(response)).toEqual({ purged_count: 0 })
      expect(await fixture.attachments.findById(id)).toMatchObject({ status: "linked" })
      expect(fixture.bucket.size()).toBe(1)
    } finally {
      scan.mockRestore()
    }
  })

  test.each(["走査後", "鍵破棄中"])(
    "%sに管理権限が失効した場合、鍵も本体も消さない",
    async (timing) => {
      const fixture = await createFixture()
      const id = await fixture.storePending()
      const revoke =
        "UPDATE system_role_bindings SET revoked_at = created_at WHERE account_id = '3bca86aa-5332-4a10-bacb-a2b82d961613'"
      if (timing === "鍵破棄中") {
        await fixture.db
          .prepare(`CREATE TRIGGER revoke_during_purge AFTER UPDATE ON system_attachments
        WHEN NEW.status='erased' BEGIN ${revoke}; END`)
          .run()
      }
      const original = fixture.attachments.findStaleUnlinked.bind(fixture.attachments)
      const scan = vi
        .spyOn(AttachmentRepository.prototype, "findStaleUnlinked")
        .mockImplementation(async (...params) => {
          const rows = await original(...params)
          if (timing === "走査後") {
            await fixture.db.prepare(revoke).run()
          }
          return rows
        })
      try {
        const response = await fixture.request("/system/attachments/purge-unlinked", {
          method: "POST",
          headers: {
            authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
          },
        })
        expect(response.status).toBe(403)
        expect(scan).toHaveBeenCalled()
        expect(await fixture.attachments.findById(id)).toMatchObject({
          status: "pending",
          wrappedDek: expect.anything(),
        })
        expect(fixture.bucket.size()).toBe(1)
      } finally {
        scan.mockRestore()
      }
    },
  )

  test("system:admin は期限切れの未紐づけ添付を掃除できる", async () => {
    const fixture = await createFixture()

    await fixture.storePending()

    expect(fixture.bucket.size()).toBe(1)

    const token = await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")

    const response = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(200)
    expect(await responseJson(response)).toEqual({ purged_count: 1 })
    expect(fixture.bucket.size()).toBe(0)
  })

  test("本体削除の失敗後は紐付けを拒否し、次回の掃除で回収する", async () => {
    const fixture = await createFixture()
    const id = await fixture.storePending()
    const headers = {
      authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
    }
    fixture.bucket.failDelete = true
    const failed = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers,
    })
    expect(failed.status).toBe(503)
    expect(await fixture.attachments.findById(id)).toMatchObject({
      status: "erased",
      wrappedDek: null,
      wrappedDekIv: null,
      linkedAt: null,
    })
    expect(
      await new SystemAttachmentEvidence(createContext(fixture.db)).prepare({
        attachmentIds: [id],
        ownerAccountId: "054361de-dcc9-4d31-9703-2a1237a8b6dd",
        linkedAttachmentIds: new Set(),
        at: purgeAt,
      }),
    ).toBeInstanceOf(Error)
    expect(fixture.bucket.size()).toBe(1)
    fixture.bucket.failDelete = false
    const retried = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers,
    })
    expect(retried.status).toBe(200)
    expect(await responseJson(retried)).toEqual({ purged_count: 1 })
    expect(await fixture.attachments.findById(id)).toBeNull()
    expect(fixture.bucket.size()).toBe(0)
  })

  test("消せない添付があっても残りを消し、消した数と残った添付を失敗と共に返す", async () => {
    const fixture = await createFixture()
    const stuck = await fixture.storePending()
    const others = [await fixture.storePending(), await fixture.storePending()]
    fixture.bucket.failDelete = (key) => key === `att/${stuck}`
    const response = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers: {
        authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
      },
    })
    expect(response.status).toBe(503)
    expect(await responseJson(response)).toEqual({
      error: "attachment purge unavailable",
      code: "attachment_purge_unavailable",
      purged_count: 2,
      failed_attachment_ids: [stuck],
    })
    expect(await fixture.attachments.findById(stuck)).toMatchObject({ status: "erased" })
    for (const id of others) {
      expect(await fixture.attachments.findById(id)).toBeNull()
    }
    expect(fixture.bucket.keys()).toEqual([`att/${stuck}`])
  })

  test("定期起動も残りを消し、消せなかった添付を失敗として返す", async () => {
    const fixture = await createFixture()
    const stuck = await fixture.storePending()
    const other = await fixture.storePending()
    fixture.bucket.failDelete = (key) => key === `att/${stuck}`
    const run = () =>
      runScheduledAttachmentPurge({
        env: {
          DB: fixture.db,
          ATTACHMENTS: fixture.bucket as unknown as R2Bucket,
          ATTACHMENT_PURGE_SCHEDULE_ENABLED: "true",
        },
        clock: () => purgeAt,
      })
    const failed = await run()
    expect(failed).toBeInstanceOf(AttachmentPurgeError)
    expect(failed).toMatchObject({
      code: "attachment_purge_incomplete",
      purgedIds: [other],
      failedIds: [stuck],
    })
    fixture.bucket.failDelete = false
    expect(await run()).toEqual([stuck])
  })

  test("消せない添付が一回の上限まであっても、次の掃除が残りの添付へ進む", async () => {
    const fixture = await createFixture()
    const stuck = await fixture.storePending()
    await fixture.db
      .prepare(
        `WITH RECURSIVE copies(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM copies WHERE n < 99)
         INSERT INTO system_attachments
           (id, owner_account_id, object_key, status, content_type, byte_size, file_name, plaintext_sha256,
            wrapped_dek, wrapped_dek_iv, content_iv, kek_version, created_at)
         SELECT printf('00000000-0000-4000-8000-%012d', n), owner_account_id,
           printf('att/00000000-0000-4000-8000-%012d', n), status, content_type, byte_size,
           file_name, plaintext_sha256, wrapped_dek, wrapped_dek_iv, content_iv, kek_version, created_at
         FROM system_attachments, copies WHERE id = ?1`,
      )
      .bind(stuck)
      .run()
    const waiting = await fixture.storePending()
    await fixture.db
      .prepare("UPDATE system_attachments SET created_at = created_at + 1 WHERE id = ?1")
      .bind(waiting)
      .run()
    fixture.bucket.failDelete = (key) => key !== `att/${waiting}`
    const headers = {
      authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
    }
    const purge = async () =>
      responseJson(
        await fixture.request("/system/attachments/purge-unlinked", { method: "POST", headers }),
      )
    expect(await purge()).toMatchObject({ purged_count: 0 })
    expect(await fixture.attachments.findById(waiting)).toMatchObject({ status: "pending" })
    expect(await purge()).toMatchObject({ purged_count: 1 })
    expect(await fixture.attachments.findById(waiting)).toBeNull()
  })

  test("DB行削除の失敗後も本体の削除と完了を再試行できる", async () => {
    const fixture = await createFixture()
    const id = await fixture.storePending()
    const headers = {
      authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
    }
    await fixture.db
      .prepare(`CREATE TRIGGER test_block_attachment_removal BEFORE DELETE ON system_attachments
      BEGIN SELECT RAISE(ABORT, 'test removal failure'); END`)
      .run()
    const failed = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers,
    })
    expect(failed.status).toBe(503)
    expect(await fixture.attachments.findById(id)).toMatchObject({ status: "erased" })
    expect(fixture.bucket.size()).toBe(0)
    await fixture.db.prepare("DROP TRIGGER test_block_attachment_removal").run()
    const retried = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers,
    })
    expect(retried.status).toBe(200)
    expect(await responseJson(retried)).toEqual({ purged_count: 1 })
    expect(await fixture.attachments.findById(id)).toBeNull()
  })

  test("期限ちょうどと紐付け済みは残し、期限前の予約行だけを回収する", async () => {
    const fixture = await createFixture()
    const boundary = await fixture.storePending()
    const linked = await fixture.storePending()
    const uploading = await fixture.storePending()
    await fixture.db
      .prepare("UPDATE system_attachments SET created_at = ?2 WHERE id = ?1")
      .bind(boundary, purgeAt.getTime() - 24 * 60 * 60 * 1000)
      .run()
    await fixture.link(linked)
    await fixture.db
      .prepare("UPDATE system_attachments SET status = 'uploading' WHERE id = ?1")
      .bind(uploading)
      .run()
    const response = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers: {
        authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
      },
    })
    expect(response.status).toBe(200)
    expect(await responseJson(response)).toEqual({ purged_count: 1 })
    expect(await fixture.attachments.findById(boundary)).toMatchObject({ status: "pending" })
    expect(await fixture.attachments.findById(linked)).toMatchObject({ status: "linked" })
    expect(await fixture.attachments.findById(uploading)).toBeNull()
    expect(fixture.bucket.size()).toBe(2)
  })

  test("二つの掃除が同じ添付を選んでも、先に消し始めた方だけが消して数える", async () => {
    const fixture = await createFixture()
    const id = await fixture.storePending()
    const headers = {
      authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
    }
    const purge = () =>
      fixture.request("/system/attachments/purge-unlinked", { method: "POST", headers })
    const original = fixture.attachments.findStaleUnlinked.bind(fixture.attachments)
    let selected = 0
    let release: () => void = () => {}
    const bothSelected = new Promise<void>((resolve) => {
      release = resolve
    })
    const scan = vi
      .spyOn(AttachmentRepository.prototype, "findStaleUnlinked")
      .mockImplementation(async (threshold, limit, now) => {
        const rows = await original(threshold, limit, now)
        selected += 1
        if (selected === 2) {
          release()
        }
        await bothSelected
        return rows
      })
    try {
      const responses = await Promise.all([purge(), purge()])
      expect(responses.map((response) => response.status)).toEqual([200, 200])
      const bodies = await Promise.all(responses.map(responseJson))
      expect(bodies).toContainEqual({ purged_count: 1 })
      expect(bodies).toContainEqual({ purged_count: 0 })
      expect(await fixture.attachments.findById(id)).toBeNull()
      expect(fixture.bucket.size()).toBe(0)
    } finally {
      scan.mockRestore()
    }
  })

  test("行の削除の応答が途切れても、行が消えていれば消した添付に数える", async () => {
    const fixture = await createFixture()
    const id = await fixture.storePending()
    const attachment = await fixture.attachments.findById(id)
    if (attachment === null || attachment instanceof Error) {
      throw new Error("attachment row missing")
    }
    const erased = await fixture.attachments.save(attachment, attachment.erase(purgeAt))
    expect(erased).toMatchObject({ status: "erased" })
    const lost = new AttachmentRepository(createContext(loseResponses(fixture.db)))
    expect(await lost.delete(id)).toBe(true)
    expect(await fixture.attachments.findById(id)).toBeNull()
  })

  test("保管先が未設定なら鍵を破棄しない", async () => {
    const fixture = await createFixture({ storageConfigured: false })
    const id = await fixture.storePending()
    const response = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers: {
        authorization: `Bearer ${await fixture.tokenOf("3bca86aa-5332-4a10-bacb-a2b82d961613")}`,
      },
    })
    expect(response.status).toBe(503)
    const row = await fixture.attachments.findById(id)
    if (row instanceof Error || row === null) {
      throw new Error("attachment row missing")
    }
    expect(row.status).toBe("pending")
    expect(row.wrappedDek).not.toBeNull()
    expect(fixture.bucket.size()).toBe(1)
  })

  test("権限のない主体は実行できず、本体も消えない", async () => {
    const fixture = await createFixture()

    await fixture.storePending()

    const token = await fixture.tokenOf("054361de-dcc9-4d31-9703-2a1237a8b6dd")

    const response = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(403)
    expect(fixture.bucket.size()).toBe(1)
  })

  test("未認証は実行できない", async () => {
    const fixture = await createFixture()

    await fixture.storePending()

    const response = await fixture.request("/system/attachments/purge-unlinked", {
      method: "POST",
    })

    expect(response.status).toBe(401)
    expect(fixture.bucket.size()).toBe(1)
  })
})
