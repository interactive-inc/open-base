import { createContext } from "@open-base/core/lib/database/create-context"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"
import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/d1"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { loseResponses } from "@tests/system/lose-responses.test-support"
import { storeTestAttachment } from "@tests/system/store-test-attachment.test-support"
import { AttachmentObjectAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import * as attachmentTables from "@open-base/core/database/schema/attachment/attachment"
import * as coreTables from "@open-base/core/database/schema/access/identity/system-core"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"

const ownerAccountId = testAccountId("acc_owner")

const now = new Date("2026-08-20T09:00:00.000Z")

function receiptBytes(): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode("%PDF-1.7 領収書 12,800円 タクシー")
}

async function createAttachmentContext(
  bucket: SystemAttachmentTestBucket,
  kekEnv: string = createSystemAttachmentTestKekEnvironment(1),
  prepared?: D1Database,
) {
  const db = prepared ?? (await createLocalD1Database())

  return {
    var: {
      ...createContext(db).var,
      attachmentScanner: undefined,
      database: drizzle(db, { schema: { ...coreTables, ...attachmentTables } }),
    },
    env: {
      DB: db,
      ATTACHMENTS: bucket as unknown as R2Bucket,
      ATTACHMENT_KEKS: kekEnv,
      ATTACHMENT_SCAN_NOT_CONFIGURED: "true",
    },
  }
}

describe("添付の保管と取り出し", () => {
  test("保管すると pending になり、object storage には暗号文だけが置かれる", async () => {
    const bucket = new SystemAttachmentTestBucket()

    const context = await createAttachmentContext(bucket)

    const plaintext = receiptBytes()

    const stored = await storeTestAttachment(context, {
      storage: context,
      ownerAccountId,
      fileName: "領収書.pdf",
      contentType: "application/pdf",
      content: plaintext,
      now,
    })

    if (stored instanceof Error) {
      throw stored
    }

    expect(stored.byteSize).toBe(plaintext.byteLength)

    const row = await new AttachmentRepository(context).findById(stored.id)

    if (row instanceof Error || row === null) {
      throw new Error("行が無い")
    }

    expect(row.status).toBe("pending")
    expect(row.ownerAccountId).toBe(ownerAccountId)
    expect(row.objectKey).toBe(`att/${stored.id}`)

    // object key にファイル名を含めない（ファイル名自体が個人情報になり得る）
    expect(row.objectKey).not.toContain("領収書")
    expect(bucket.keys()).toEqual([`att/${stored.id}`])

    const bytes = bucket.storedBytes(`att/${stored.id}`)

    if (bytes === null) {
      throw new Error("本体が無い")
    }

    expect(bytes).not.toEqual(plaintext)
    expect(new TextDecoder().decode(bytes)).not.toContain("領収書")
  })

  test("種類の書式の崩れと、大きさの無い本体を拒否する", async () => {
    const bucket = new SystemAttachmentTestBucket()

    const context = await createAttachmentContext(bucket)

    const rejectedType = await storeTestAttachment(context, {
      storage: context,
      ownerAccountId,
      fileName: "receipt.pdf",
      contentType: "text/html\r\nx-injected: 1",
      content: receiptBytes(),
      now,
    })

    expect(rejectedType).toBeInstanceOf(Error)

    for (const [byteSize, code] of [
      [0, "attachment_empty_content"],
      [-1, "attachment_byte_size_invalid"],
      [1.5, "attachment_byte_size_invalid"],
      [Number.NaN, "attachment_byte_size_invalid"],
    ] as const) {
      expect(
        await storeTestAttachment(context, {
          storage: context,
          ownerAccountId,
          fileName: "receipt.pdf",
          contentType: "application/pdf",
          content: receiptBytes(),
          byteSize,
          now,
        }),
      ).toMatchObject({ code })
    }

    // 拒否したものは object storage にも行にも残らない
    expect(bucket.size()).toBe(0)
  })

  test("大きさに上限を設けず、届いた量が申告と違う本体だけを断る", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const context = await createAttachmentContext(bucket)
    const props = {
      storage: context,
      ownerAccountId,
      fileName: "recording.mov",
      contentType: "video/quicktime",
      content: new Uint8Array(30 * 1024 * 1024),
      now,
    }

    expect(await storeTestAttachment(context, props)).toMatchObject({
      status: "pending",
      byteSize: 30 * 1024 * 1024,
    })
    expect(bucket.size()).toBe(1)

    expect(
      await storeTestAttachment(context, { ...props, byteSize: 30 * 1024 * 1024 + 1 }),
    ).toMatchObject({ code: "attachment_byte_size_mismatch" })

    // 本体は残らず、行は掃除が消す `uploading` のまま残る。
    expect(bucket.size()).toBe(1)
    expect(
      await context.env.DB.prepare(
        "SELECT status, plaintext_sha256 FROM system_attachments WHERE status <> 'pending'",
      ).all(),
    ).toMatchObject({ results: [{ status: "uploading", plaintext_sha256: "" }] })
  })

  test("KEK 未設定では保管も取り出しもできない", async () => {
    const bucket = new SystemAttachmentTestBucket()

    const base = await createAttachmentContext(bucket)
    const context = {
      ...base,
      env: { ...base.env, ATTACHMENT_KEKS: undefined },
    }

    const stored = await storeTestAttachment(context, {
      storage: context,
      ownerAccountId,
      fileName: "領収書.pdf",
      contentType: "application/pdf",
      content: receiptBytes(),
      now,
    })

    expect(stored).toBeInstanceOf(Error)
  })
})

test("同じ保存先への再書き込みと競合は元の暗号文を上書きしない", async () => {
  const bucket = new SystemAttachmentTestBucket()
  const context = await createAttachmentContext(bucket)
  const adapter = new AttachmentObjectAdapter(context)
  const original = new Uint8Array([1, 2, 3])
  const replacement = new Uint8Array([4, 5, 6])
  const streamOf = (bytes: Uint8Array<ArrayBuffer>) => new Blob([bytes]).stream()
  const results = await Promise.all([
    adapter.put(context, "att/immutable-object", streamOf(original)),
    adapter.put(context, "att/immutable-object", streamOf(replacement)),
  ])
  expect(results.filter((result) => result instanceof Error)).toHaveLength(1)
  expect(bucket.storedBytes("att/immutable-object")).toEqual(original)
  expect(await adapter.put(context, "att/immutable-object", streamOf(original))).toBeInstanceOf(
    Error,
  )
  expect(bucket.storedBytes("att/immutable-object")).toEqual(original)
})

test("添付の置き場所ではないキーには触らない", async () => {
  const bucket = new SystemAttachmentTestBucket()
  const context = await createAttachmentContext(bucket)
  const adapter = new AttachmentObjectAdapter(context)
  await bucket.put("other/file", new Uint8Array([1]))

  for (const result of [
    await adapter.put(context, "other/new", new Blob([new Uint8Array([2])]).stream()),
    await adapter.get(context, "other/file", { offset: 0, length: 1 }),
    await adapter.exists(context, "other/file"),
    await adapter.delete(context, "other/file"),
  ]) {
    expect(result).toMatchObject({ code: "attachment_object_key_invalid" })
  }

  expect(bucket.keys()).toEqual(["other/file"])
})

describe("預ける本人の確かめと、途切れた応答", () => {
  /** 預ける本人が今も有効かを、書き込みと同じバッチで確かめる文を添えて預ける。 */
  function store(context: Awaited<ReturnType<typeof createAttachmentContext>>) {
    const active = abortUnless({
      database: context.var.database,
      condition: sql`EXISTS (SELECT 1 FROM system_accounts
        WHERE id = ${ownerAccountId} AND status = 'active')`,
      reason: "system_read_authorization_changed",
    })

    return storeTestAttachment(
      context,
      {
        storage: context,
        ownerAccountId,
        fileName: " 領収書.pdf ",
        contentType: "application/pdf",
        content: receiptBytes(),
        now,
      },
      [toD1Statement(context.env.DB, active)],
    )
  }

  async function addOwner(db: D1Database, status: "active" | "suspended") {
    await db
      .prepare(
        `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
         VALUES (?1, ?2, 0, ?3, ?3)`,
      )
      .bind(ownerAccountId, status, now.getTime())
      .run()
  }

  test("予約の時に止まっている本人の添付は、行も本体も残さない", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const context = await createAttachmentContext(bucket)
    await addOwner(context.env.DB, "suspended")

    expect(await store(context)).toBeInstanceOf(Error)
    expect(bucket.size()).toBe(0)
    expect(
      await context.env.DB.prepare("SELECT count(*) AS n FROM system_attachments").first("n"),
    ).toBe(0)
  })

  test("本体を書く間に本人が止まったら、確定せずに掃除へ残す", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const context = await createAttachmentContext(bucket)
    await addOwner(context.env.DB, "active")
    const put = bucket.put.bind(bucket)
    bucket.put = async (key, value, options) => {
      await context.env.DB.prepare("UPDATE system_accounts SET status = 'suspended'").run()

      return put(key, value, options)
    }

    expect(await store(context)).toBeInstanceOf(Error)
    expect(
      await context.env.DB.prepare("SELECT status FROM system_attachments").all(),
    ).toMatchObject({ results: [{ status: "uploading" }] })
  })

  test("予約と確定の応答が途切れても、書けていれば預かる", async () => {
    const bucket = new SystemAttachmentTestBucket()
    const db = await createLocalD1Database()
    await addOwner(db, "active")

    const stored = await store(await createAttachmentContext(bucket, undefined, loseResponses(db)))

    expect(stored).toMatchObject({ status: "pending", fileName: "領収書.pdf" })
    expect(await db.prepare("SELECT id, status FROM system_attachments").all()).toMatchObject({
      results: [{ id: stored instanceof Error ? null : stored.id, status: "pending" }],
    })
    expect(bucket.size()).toBe(1)
  })
})
