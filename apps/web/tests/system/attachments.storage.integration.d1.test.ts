import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { StoreEncryptedAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/store-encrypted-attachment.adapter"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { testAccountId, testDerivedId } from "@tests/system/system-test-id.test-support"
import { StartSystemProcedure } from "@open-base/core/system/workflow/interface/operations/start-system-procedure"
import { SystemWorkflow } from "@open-base/core/system/workflow/interface/operations/system-workflow"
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

/** 廃止した記録の保全の申請は導入先に残り得るので、その本文が指す添付を掃除から守り続ける。 */
test("保全提案が参照した添付は掃除しない", async () => {
  const now = new Date()
  const context = await createAttachmentContext(new SystemAttachmentTestBucket())
  const store = async () => {
    const stored = await new StoreAttachment(context, {
      writer: new StoreEncryptedAttachmentAdapter(context),
    }).execute({
      storage: context,
      ownerAccountId,
      fileName: "original.pdf",
      contentType: "application/pdf",
      content: receiptBytes(),
      now,
    })
    if (stored instanceof Error) {
      throw stored
    }
    return stored
  }
  const attachment = await store()
  const unreferenced = await store()
  for (const accountId of [ownerAccountId, "95968d87-d176-408a-95b6-f974400b253b"]) {
    await context.env.DB.prepare(
      "INSERT INTO system_accounts(id,status,created_at,updated_at) VALUES (?1,'active',0,0)",
    )
      .bind(accountId)
      .run()
    await context.env.DB.prepare(
      "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES (?1,?2,'human',?2,1,0,0)",
    )
      .bind(testDerivedId("principal", accountId), accountId)
      .run()
  }
  await execSql(
    context.env.DB,
    `INSERT INTO system_procedure_definitions(key,current_revision,status,created_at,updated_at) VALUES ('record-preservation',1,'active',0,0);
      INSERT INTO system_procedure_definition_revisions(procedure_key,revision,title,category,input_schema_json,decision_policy_json,created_by_account_id,created_at)
      VALUES ('record-preservation',1,'Preserve records','operation','{}','{}','${ownerAccountId}',0)`,
  )
  const later = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000)
  const threshold = new Date(later.getTime() - 24 * 60 * 60 * 1000)
  const beforeSubmission = await new AttachmentAdapter(context).listStaleUnlinked(
    threshold,
    100,
    later,
  )
  if (beforeSubmission instanceof Error) {
    throw beforeSubmission
  }
  expect(beforeSubmission.map((item) => item.id)).toContain(attachment.id)
  const writer = new SystemWorkflow(context).withGuards({
    ...context,
    startGuards: [],
  })
  // 添付を指さない提案があっても、ほかの添付の掃除は止めない。
  for (const reference of [{ attachmentId: attachment.id }, {}]) {
    const recordId = crypto.randomUUID()
    const started = await new StartSystemProcedure(context, { writer }).execute({
      seriesId: crypto.randomUUID(),
      version: 1,
      procedureKey: "record-preservation",
      procedureRevision: 1,
      body: {
        version: 1,
        operation: "system.record.preserve",
        recordId,
        ...reference,
      },
      createdByAccountId: new AccountIdValue({ value: ownerAccountId }).value,
      supersedesProposalId: null,
      createdAt: now,
      subject: {
        context: "system",
        kind: "record-preservation",
        id: recordId,
        version: "1",
      },
      firstTask: {
        key: "review",
        requiredApprovals: 1,
        openedAt: now,
        dueAt: null,
        excludedAccountIds: [new AccountIdValue({ value: ownerAccountId }).value],
        candidates: [
          {
            accountId: new AccountIdValue({ value: "95968d87-d176-408a-95b6-f974400b253b" }).value,
            source: "primary",
            evidenceContext: "sample-source",
            evidenceKind: "qualification",
            evidenceId: "preservation-reviewer",
            evidenceVersion: "1",
            eligibilityDigest: new ProposalDigestValue({ value: "a".repeat(64) }).value,
            eligibleFrom: null,
            resolvedAt: now,
          },
        ],
      },
    })
    if (started instanceof Error) {
      throw started
    }
  }
  const stale = await new AttachmentAdapter(context).listStaleUnlinked(threshold, 100, later)
  if (stale instanceof Error) {
    throw stale
  }
  expect(stale.map((item) => item.id)).toEqual([unreferenced.id])
  expect(
    await new AttachmentAdapter(context).claimUnlinkedPurge(attachment.id, threshold, later),
  ).toBeNull()
  expect(
    await new AttachmentAdapter(context).claimUnlinkedPurge(unreferenced.id, threshold, later),
  ).toMatchObject({ id: unreferenced.id, status: "erased" })
})
