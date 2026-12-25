import { StoreEncryptedAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/store-encrypted-attachment.adapter"
import { createContext } from "@open-base/core/lib/database/create-context"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"
import { StoreAttachment } from "@open-base/core/system/attachment/application/store-attachment"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import * as attachmentTables from "@open-base/core/database/schema/system/attachment"
import * as coreTables from "@open-base/core/database/schema/system/identity/system-core"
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
) {
  const db = await createLocalD1Database()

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

    const stored = await new StoreAttachment(context, {
      writer: new StoreEncryptedAttachmentAdapter(context),
    }).execute({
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

    const row = await new AttachmentAdapter(context).findById(stored.id)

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

  test("許可していない形式と上限超過を拒否する", async () => {
    const bucket = new SystemAttachmentTestBucket()

    const context = await createAttachmentContext(bucket)

    const rejectedType = await new StoreAttachment(context, {
      writer: new StoreEncryptedAttachmentAdapter(context),
    }).execute({
      storage: context,
      ownerAccountId,
      fileName: "script.exe",
      contentType: "application/octet-stream",
      content: receiptBytes(),
      now,
    })

    expect(rejectedType).toBeInstanceOf(Error)

    const rejectedSize = await new StoreAttachment(context, {
      writer: new StoreEncryptedAttachmentAdapter(context),
    }).execute({
      storage: context,
      ownerAccountId,
      fileName: "huge.pdf",
      contentType: "application/pdf",
      content: new Uint8Array(25 * 1024 * 1024 + 1),
      now,
    })

    expect(rejectedSize).toBeInstanceOf(Error)

    // 拒否したものは object storage にも行にも残らない
    expect(bucket.size()).toBe(0)
  })

  test("KEK 未設定では保管も取り出しもできない", async () => {
    const bucket = new SystemAttachmentTestBucket()

    const base = await createAttachmentContext(bucket)
    const context = {
      ...base,
      env: { ...base.env, ATTACHMENT_KEKS: undefined },
    }

    const stored = await new StoreAttachment(context, {
      writer: new StoreEncryptedAttachmentAdapter(context),
    }).execute({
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
  const adapter = new AttachmentObjectAdapter(context).forStorage(context)
  const original = new Uint8Array([1, 2, 3])
  const replacement = new Uint8Array([4, 5, 6])
  const results = await Promise.all([
    adapter.put("att/immutable-object", original),
    adapter.put("att/immutable-object", replacement),
  ])
  expect(results.filter((result) => result instanceof Error)).toHaveLength(1)
  expect(bucket.storedBytes("att/immutable-object")).toEqual(original)
  expect(await adapter.put("att/immutable-object", original)).toBeInstanceOf(Error)
  expect(bucket.storedBytes("att/immutable-object")).toEqual(original)
})
