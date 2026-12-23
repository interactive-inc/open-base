import { disclosurePolicyFields } from "@open-base/core/system/record/lib/preserved-record-disclosure-policy-fields"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { StoreEncryptedAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/store-encrypted-attachment.adapter"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { testAccountId, testDerivedId } from "@tests/system/system-test-id.test-support"
import { z } from "zod"
import { preservedRecordFields } from "@open-base/core/system/record/lib/preserved-record-fields"
import { RECORD_BINARY_CONTENT_TYPE } from "@open-base/core/system/attachment/lib/record-payload-format"
import { toAttachmentRecordBytes } from "@open-base/core/system/record/test/to-attachment-record-bytes.test-support"
import { toBinaryRecordPayload } from "@open-base/core/system/record/test/to-binary-record-payload.test-support"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment-preservation.repository"
import { AttachmentRecordContentValue } from "@open-base/core/system/record/domain/values/attachment-record-content.value"
import { StartSystemProcedure } from "@open-base/core/system/workflow/interface/operations/start-system-procedure"
import { SystemWorkflow } from "@open-base/core/system/workflow/interface/operations/system-workflow"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/record-preservation-proposal.value"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"
import { DisclosePreservedRecordPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/disclose-preserved-record-persistence.adapter"
import { GET as RECORD_CONTENT } from "@/routes/system.preserved-records.$recordId.content"
import { systemFactory } from "@/api/http/system/system-factory"
import { SystemHTTPException } from "@/api/http/system/errors"
import { SystemAccessTokenIssuer } from "@open-base/core/system/identity/lib/system-access-token-issuer"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { DisclosePreservedRecordContent } from "@open-base/core/system/record/interface/queries/disclose-preserved-record-content"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { AttachmentPreservationEntity } from "@open-base/core/system/attachment/domain/entities/attachment-preservation.entity"
import { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/verify-preserved-record-content.adapter"
import { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { PreservedRecordPayloadValue } from "@open-base/core/system/record/domain/values/preserved-record-payload.value"
import { decryptAttachment } from "@open-base/core/system/attachment/lib/decrypt-attachment"
import { AttachmentKekRegistry } from "@open-base/core/system/attachment/lib/attachment-kek-registry"
import { describe, expect, vi, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"
import { StoreAttachment } from "@open-base/core/system/attachment/application/store-attachment"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import * as attachmentTables from "@open-base/core/database/schema/system/attachment"
import * as coreTables from "@open-base/core/database/schema/system/identity/system-core"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { prepareDisclosurePolicyRows } from "@tests/system/prepare-disclosure-policy-rows.test-support"
import { preparePreservedRecordRows } from "@tests/system/prepare-preserved-record-rows.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"

const ownerAccountId = testAccountId("acc_owner")

const now = new Date("2026-08-20T09:00:00.000Z")

type PreservedRecordSourceInput = Readonly<{
  sourceNamespace: string
  ownerContext: string
  recordKind: string
  recordId: string
  formatId: string
  formatVersion: number
  sourceRevision: string | null
  sourceRecordedAt: string | null
  capturedAt: string
  contentDigest: string
}>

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

/** 保全本文をbinary形式で暗号化し、紐付け前の添付として保管する。 */
async function storeRecordContent(
  context: Awaited<ReturnType<typeof createAttachmentContext>>,
  props: Readonly<{ source: PreservedRecordSourceInput; content: Uint8Array; now: Date }>,
) {
  const attachment = await new StoreEncryptedAttachmentAdapter(context).execute({
    storage: context,
    ownerAccountId,
    fileName: "preserved-record.bin",
    contentType: RECORD_BINARY_CONTENT_TYPE,
    content: toBinaryRecordPayload(props.source, props.content),
    now: props.now,
  })
  if (attachment instanceof Error) {
    throw attachment
  }
  return attachment
}

/** 保全済みの記録が参照する状態まで、添付を直接紐付ける。 */
async function linkAttachment(database: D1Database, id: string, at: Date) {
  await database
    .prepare("UPDATE system_attachments SET status = 'linked', linked_at = ? WHERE id = ?")
    .bind(at.getTime(), id)
    .run()
}

function recordAudit(
  snapshot: Readonly<{ id: string; auditEventId: string; actorAccountId: string }>,
  action: string,
  targetType: string,
  at: Date,
) {
  const event = SystemAuditEventEntity.restore({
    eventId: snapshot.auditEventId,
    actorAccountId: snapshot.actorAccountId,
    action,
    targetType,
    targetId: snapshot.id,
    outcome: "succeeded",
    reasonCode: null,
    authorizationJson: null,
    beforeJson: null,
    afterJson: JSON.stringify(snapshot),
    metadataJson: null,
    occurredAtEpochMilliseconds: at.getTime(),
  })
  if (event instanceof Error) {
    throw event
  }
  return event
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

test("原記録の本文と不足する来歴を暗号化保存し、空の元ファイルも復元できる", async () => {
  for (const fixture of [
    {
      text: "abc",
      digest: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      base64: "YWJj",
    },
    {
      text: "",
      digest: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      base64: "",
    },
  ]) {
    const bucket = new SystemAttachmentTestBucket()
    const context = await createAttachmentContext(bucket)
    const source = {
      sourceNamespace: "source-tenant-1",
      ownerContext: "sample-records",
      recordKind: "record",
      recordId: "original-1",
      formatId: "sample-record",
      formatVersion: 1,
      sourceRevision: null,
      sourceRecordedAt: null,
      capturedAt: now.toISOString(),
      contentDigest: fixture.digest,
    }
    const attachment = await storeRecordContent(context, {
      source,
      content: new TextEncoder().encode(fixture.text),
      now,
    })
    const row = await new AttachmentAdapter(context).findById(attachment.id)
    if (row === null || row instanceof Error) {
      throw new Error("missing prepared attachment")
    }
    expect(row.status).toBe("pending")
    const recordInput = {
      id: crypto.randomUUID(),
      source,
      attachmentId: row.id,
      attachmentDigest: row.plaintextSha256,
      preservationId: crypto.randomUUID(),
      disclosurePolicyId: crypto.randomUUID(),
      disclosurePolicyRevision: 1,
      sourceAuthorizationRef: {
        context: "sample-records",
        kind: "export-grant",
        id: "grant-1",
        version: "1",
      },
      actorAccountId: ownerAccountId,
      finalizedAt: now.toISOString(),
      reason: "Preserve original",
      auditEventId: crypto.randomUUID(),
    }
    const record = PreservedRecordEntity.create(recordInput)
    if (record instanceof Error) {
      throw record
    }
    expect(
      await new VerifyPreservedRecordContentAdapter(context).execute({ options: context, record }),
    ).toBeInstanceOf(Error)
    await linkAttachment(context.env.DB, row.id, now)
    const verified = await new VerifyPreservedRecordContentAdapter(context).execute({
      options: context,
      record,
    })
    if (verified instanceof Error) {
      throw verified
    }
    expect(new TextDecoder().decode(verified.payload.content.toBytes())).toBe(fixture.text)
    for (const mismatch of [
      { ...recordInput, actorAccountId: "5a1002aa-114b-4590-b6a2-708821897ee7" },
      { ...recordInput, attachmentDigest: "f".repeat(64) },
      { ...recordInput, source: { ...source, sourceNamespace: "other-source" } },
      { ...recordInput, source: { ...source, sourceRevision: "invented-revision" } },
    ]) {
      const different = PreservedRecordEntity.create(mismatch)
      if (different instanceof Error) {
        throw different
      }
      expect(
        await new VerifyPreservedRecordContentAdapter(context).execute({
          options: context,
          record: different,
        }),
      ).toBeInstanceOf(Error)
    }
    const ciphertext = await new AttachmentObjectAdapter(context).get(context, row.objectKey)
    if (ciphertext instanceof Error) {
      throw ciphertext
    }
    const registry = AttachmentKekRegistry.fromEnv(context.env.ATTACHMENT_KEKS)
    if (registry instanceof Error) {
      throw registry
    }
    if (row.wrappedDek === null || row.wrappedDekIv === null) {
      throw new Error("prepared content key is unavailable")
    }
    const decoded = await decryptAttachment(
      ciphertext,
      {
        wrappedDek: row.wrappedDek,
        wrappedDekIv: row.wrappedDekIv,
        contentIv: row.contentIv,
        kekVersion: row.kekVersion,
      },
      registry.current(),
    )
    if (decoded instanceof Error) {
      throw decoded
    }
    expect(new TextDecoder().decode(ciphertext)).not.toContain("source-tenant-1")
    const restored = await PreservedRecordPayloadValue.restore(decoded, record.source, "binary")
    if (restored instanceof Error) {
      throw restored
    }
    expect(new TextDecoder().decode(restored.content.toBytes())).toBe(fixture.text)
    expect(new TextDecoder().decode(decoded.subarray(0, 4))).toBe("RCP2")
    expect(restored.source.fields()).toEqual(source)
    const ordinaryUpload = await new StoreAttachment(context, {
      writer: new StoreEncryptedAttachmentAdapter(context),
    }).execute({
      storage: context,
      ownerAccountId,
      fileName: "record.json",
      contentType: attachment.contentType,
      content: decoded,
      now,
    })
    expect(ordinaryUpload).toBeInstanceOf(Error)
    expect(bucket.size()).toBe(1)
    await bucket.put(row.objectKey, new Uint8Array([1, 2, 3]).buffer)
    expect(
      await new VerifyPreservedRecordContentAdapter(context).execute({
        options: context,
        record,
      }),
    ).toBeInstanceOf(Error)
    expect(await new AttachmentAdapter(context).findById(row.id)).toMatchObject({
      status: "linked",
    })
  }
})

/** 保全する原記録を暗号化して預け、確定に使う記録・開示設定・保全を用意する。 */
async function createRecordFixture(now: Date, asAttachment: boolean) {
  const bucket = new SystemAttachmentTestBucket()
  const context = await createAttachmentContext(bucket)
  const captureBytes = await (async () => {
    const bytes = new TextEncoder().encode("abc")
    if (!asAttachment) {
      return bytes
    }
    const attachment = await AttachmentRecordContentValue.create(
      {
        id: "source-1",
        fileName: "原本 '件'.pdf",
        contentType: "application/pdf",
        byteSize: bytes.byteLength,
        sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        ownerAccountId,
        createdAt: now.toISOString(),
        linkedAt: now.toISOString(),
      },
      bytes,
    )
    if (attachment instanceof Error) {
      throw attachment
    }
    return toAttachmentRecordBytes(attachment.metadata, attachment.contentBytes())
  })()
  const captureDigest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", captureBytes))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
  const source = {
    sourceNamespace: "sample-source",
    ownerContext: "sample-records",
    recordKind: "record",
    recordId: "source-1",
    formatId: asAttachment ? "system-attachment-record" : "sample-record",
    formatVersion: 1,
    sourceRevision: null,
    sourceRecordedAt: null,
    capturedAt: now.toISOString(),
    contentDigest: captureDigest,
  }
  const attachment = await storeRecordContent(context, { source, content: captureBytes, now })
  const row = await new AttachmentAdapter(context).findById(attachment.id)
  if (row instanceof Error || row === null) {
    throw new Error("missing pending attachment")
  }
  const record = PreservedRecordEntity.create({
    id: crypto.randomUUID(),
    source: source,
    attachmentId: row.id,
    attachmentDigest: row.plaintextSha256,
    preservationId: crypto.randomUUID(),
    disclosurePolicyId: crypto.randomUUID(),
    disclosurePolicyRevision: 1,
    sourceAuthorizationRef: {
      context: "sample-records",
      kind: "export-grant",
      id: "grant-1",
      version: "1",
    },
    actorAccountId: ownerAccountId,
    finalizedAt: now.toISOString(),
    reason: "Preserve original",
    auditEventId: crypto.randomUUID(),
  })
  if (record instanceof Error) {
    throw record
  }
  const disclosure = PreservedRecordDisclosurePolicyEntity.create({
    id: record.disclosurePolicyId,
    revision: 1,
    recordId: record.id,
    status: "active",
    publishedAt: now.toISOString(),
    actorAccountId: ownerAccountId,
    reason: "Authorized preservation",
    auditEventId: crypto.randomUUID(),
    grants: [
      ...["agent", "service", "connector"].map((kind) => ({
        accountId: testAccountId(`reader-${kind}`),
        actions: ["read"],
        purposes: ["review"],
        validFrom: now.toISOString(),
        validUntil: null,
      })),
      {
        accountId: "eb2aaac2-352f-4196-8e01-adea61c54466",
        actions: ["read"],
        purposes: ["review"],
        validFrom: now.toISOString(),
        validUntil: new Date(now.getTime() + 3600000).toISOString(),
      },
      {
        accountId: "8c7435a1-1641-435b-90f2-a437ade56f20",
        actions: ["export"],
        purposes: ["archive"],
        validFrom: now.toISOString(),
        validUntil: null,
      },
    ],
  })
  if (disclosure instanceof Error) {
    throw disclosure
  }
  const preservation = AttachmentPreservationEntity.create({
    id: record.preservationId,
    attachmentId: row.id,
    sha256: row.plaintextSha256,
    kind: "hold",
    retainUntil: null,
    reason: "Preserve original",
    actorAccountId: ownerAccountId,
    createdAt: now.toISOString(),
    auditEventId: crypto.randomUUID(),
    revision: 1,
    release: null,
  })
  if (preservation instanceof Error) {
    throw preservation
  }
  return { bucket, context, captureBytes, row, record, disclosure, preservation }
}

test("保全提案が参照した添付は掃除しない", async () => {
  const now = new Date()
  const { context, row, record, disclosure, preservation } = await createRecordFixture(now, false)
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
  const proposal = await RecordPreservationProposalValue.create({
    record,
    disclosure,
    preservation,
  })
  if (proposal instanceof Error) {
    throw proposal
  }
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
  expect(beforeSubmission.map((attachment) => attachment.id)).toContain(row.id)
  const writer = new SystemWorkflow(context).withGuards({
    ...context,
    startGuards: [],
  })
  const started = await new StartSystemProcedure(context, { writer }).execute({
    seriesId: crypto.randomUUID(),
    version: 1,
    procedureKey: "record-preservation",
    procedureRevision: 1,
    body: JSON.parse(proposal.canonical.toString()),
    createdByAccountId: zAccountId.parse(ownerAccountId),
    supersedesProposalId: null,
    createdAt: now,
    subject: {
      context: "system",
      kind: "record-preservation",
      id: record.id,
      version: "1",
    },
    firstTask: {
      key: "review",
      requiredApprovals: 1,
      openedAt: now,
      dueAt: null,
      excludedAccountIds: [zAccountId.parse(ownerAccountId)],
      candidates: [
        {
          accountId: zAccountId.parse("95968d87-d176-408a-95b6-f974400b253b"),
          source: "primary",
          evidenceContext: "sample-source",
          evidenceKind: "qualification",
          evidenceId: "preservation-reviewer",
          evidenceVersion: "1",
          eligibilityDigest: proposal.digest.toString(),
          eligibleFrom: null,
          resolvedAt: now,
        },
      ],
    },
  })
  if (started instanceof Error) {
    throw started
  }
  expect(started.proposal.digest).toBe(proposal.digest.toString())
  const stale = await new AttachmentAdapter(context).listStaleUnlinked(threshold, 100, later)
  if (stale instanceof Error) {
    throw stale
  }
  expect(stale.map((attachment) => attachment.id)).not.toContain(row.id)
  expect(
    await new AttachmentAdapter(context).claimUnlinkedPurge(row.id, threshold, later),
  ).toBeNull()
})

test.each([false, true])(
  "確定した保全記録の原文を、許可された主体と目的だけへ監査とともに開示する（添付の記録: %s）",
  async (asAttachment) => {
    const now = new Date()
    const { bucket, context, captureBytes, row, record, disclosure, preservation } =
      await createRecordFixture(now, asAttachment)
    await execSql(
      context.env.DB,
      "CREATE TABLE test_source_authority (allowed INTEGER); INSERT INTO test_source_authority VALUES (1)",
    )
    await context.env.DB.batch([
      ...prepareDisclosurePolicyRows(
        context,
        disclosure,
        recordAudit(
          disclosure,
          "system.record.disclosure_policy.published",
          "system:record-disclosure-policy",
          now,
        ),
      ),
      ...new AttachmentPreservationRepository(context).prepareWrite(
        { assertions: [] },
        preservation,
        recordAudit(
          preservation,
          "system.attachment.preservation.created",
          "system:attachment-preservation",
          now,
        ),
      ),
      ...preparePreservedRecordRows(
        context,
        record,
        recordAudit(
          preservedRecordFields(record),
          "system.record.preserved",
          "system:preserved-record",
          now,
        ),
      ),
    ])
    expect(await new AttachmentAdapter(context).findById(row.id)).toMatchObject({
      status: "linked",
    })
    const clock = { at: now }
    const readContext = { env: context.env, var: { ...context.var, now: () => clock.at } }
    const readerId = "eb2aaac2-352f-4196-8e01-adea61c54466"
    const readerPersistence = new DisclosePreservedRecordPersistenceAdapter(
      context,
    ).withAuthorization({
      ...context,
      assertions: [
        context.env.DB.prepare(
          "SELECT CASE WHEN (SELECT allowed FROM test_source_authority) = 1 THEN 1 ELSE json_extract('', '$') END",
        ),
      ],
    })
    const readerVerifier = new VerifyPreservedRecordContentAdapter(readContext)
    const reader = new DisclosePreservedRecordContent(
      readContext,
      readerPersistence,
      readerVerifier,
      readContext.env,
    )
    const request = {
      accountId: readerId,
      recordId: record.id,
      action: "read",
      purpose: "review",
    } as const
    expect(await reader.execute({ ...request, action: "export" })).toBeInstanceOf(Error)
    expect(await reader.execute({ ...request, purpose: "other" })).toBeInstanceOf(Error)
    const original = await reader.execute(request)
    if (original instanceof Error) {
      throw original
    }
    expect(original.content).toEqual(captureBytes)
    expect(original.source.sourceRecordedAt).toBeNull()
    const exporterId = "8c7435a1-1641-435b-90f2-a437ade56f20"
    const exporterPersistence = new DisclosePreservedRecordPersistenceAdapter(
      context,
    ).withAuthorization({
      ...context,
      assertions: [
        context.env.DB.prepare(
          "SELECT CASE WHEN (SELECT allowed FROM test_source_authority) = 1 THEN 1 ELSE json_extract('', '$') END",
        ),
      ],
    })
    const exporterVerifier = new VerifyPreservedRecordContentAdapter(readContext)
    const exporter = new DisclosePreservedRecordContent(
      readContext,
      exporterPersistence,
      exporterVerifier,
      readContext.env,
    )
    expect(await exporter.execute({ ...request, accountId: exporterId })).toBeInstanceOf(Error)
    const exported = await exporter.execute({
      accountId: exporterId,
      recordId: record.id,
      action: "export",
      purpose: "archive",
    })
    if (exported instanceof Error) {
      throw exported
    }
    expect(exported.content).toEqual(captureBytes)
    await execSql(
      context.env.DB,
      "INSERT INTO system_accounts (id,status,token_version,created_at,updated_at) VALUES ('eb2aaac2-352f-4196-8e01-adea61c54466','active',0,100,100); INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES ('61c03c32-b3c6-41c8-861f-f84868b70c5c','eb2aaac2-352f-4196-8e01-adea61c54466','human','Viewer',1,100,100); INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES ('6d947d9f-a028-4025-8113-1d4d9d300ea2','record:reader','custom','Reader',100,100); INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES ('6d947d9f-a028-4025-8113-1d4d9d300ea2','system:record:read'); INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES ('dfd5bbdb-f9ff-47b9-8287-6e97e4e2486a','eb2aaac2-352f-4196-8e01-adea61c54466','6d947d9f-a028-4025-8113-1d4d9d300ea2',100)",
    )
    const secret = "record-http-test-secret-only"
    const token = await new SystemAccessTokenIssuer(secret).issue({
      accountId: zAccountId.parse("eb2aaac2-352f-4196-8e01-adea61c54466"),
      tokenVersion: 0,
      now,
    })
    if (token instanceof Error) {
      throw token
    }
    const http = systemFactory
      .createApp()
      .use("*", systemDatabaseMiddleware)
      .use("*", async (c, next) => {
        c.set("now", () => clock.at)
        await next()
      })
      .get("/system/preserved-records/:recordId/content", ...RECORD_CONTENT)
      .onError((error, c) => {
        if (error instanceof SystemHTTPException) {
          return c.json({ error: error.code }, error.status)
        }
        return c.json({ error: "unexpected" }, 500)
      })
    const endpoint = `/system/preserved-records/${record.id}/content?action=read&purpose=review`
    const environment = { ...context.env, JWT_SECRET: secret }
    const headers = { authorization: `Bearer ${token}` }
    expect((await http.request(endpoint, {}, environment)).status).toBe(401)
    expect(
      (
        await http.request(
          endpoint.replace("action=read", "action=export"),
          { headers },
          environment,
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await http.request(
          endpoint.replace("purpose=review", "purpose=other"),
          { headers },
          environment,
        )
      ).status,
    ).toBe(403)
    const response = await http.request(endpoint, { headers }, environment)
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("content-type")).toBe("application/octet-stream")
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(captureBytes)
    const file = await http.request(`${endpoint}&format=attachment`, { headers }, environment)
    if (asAttachment) {
      expect(file.status).toBe(200)
      expect(file.headers.get("content-type")).toBe("application/pdf")
      expect(file.headers.get("content-disposition")).toBe(
        "attachment; filename*=UTF-8''%E5%8E%9F%E6%9C%AC%20%27%E4%BB%B6%27.pdf",
      )
      expect(file.headers.get("cache-control")).toBe("no-store")
      expect(file.headers.get("x-content-type-options")).toBe("nosniff")
      expect(await file.text()).toBe("abc")
      const restoreAttachment = AttachmentRecordContentValue.restore.bind(
        AttachmentRecordContentValue,
      )
      const revoke = vi
        .spyOn(AttachmentRecordContentValue, "restore")
        .mockImplementation(async (bytes) => {
          const decoded = await restoreAttachment(bytes)
          await execSql(
            context.env.DB,
            "DELETE FROM system_iam_role_permissions WHERE role_id='6d947d9f-a028-4025-8113-1d4d9d300ea2' AND permission_key='system:record:read'",
          )
          return decoded
        })
      try {
        const denied = await http.request(`${endpoint}&format=attachment`, { headers }, environment)
        expect(denied.status).toBe(503)
        expect(z.strictObject({ error: z.string() }).parse(await denied.json())).toEqual({
          error: "preserved_record_unavailable",
        })
      } finally {
        revoke.mockRestore()
        await execSql(
          context.env.DB,
          "INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES ('6d947d9f-a028-4025-8113-1d4d9d300ea2','system:record:read')",
        )
      }
    } else {
      expect(file.status).toBe(400)
    }
    for (const kind of ["agent", "service", "connector"]) {
      const accountId = testAccountId(`reader-${kind}`)
      const credentialId = testDerivedId("credential", kind)
      if (kind === "connector") {
        await execSql(
          context.env.DB,
          "INSERT INTO system_connectors(id,key,name,direction,transport,status,revision,created_at,updated_at) VALUES ('6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15','record-connector','Record connector','bidirectional','api','active',1,100,100)",
        )
      }
      await context.env.DB.prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?1,'active',0,100,100)",
      )
        .bind(accountId)
        .run()
      await context.env.DB.prepare(
        "INSERT INTO system_principals(id,account_id,kind,name,connector_id,revision,created_at,updated_at) VALUES (?1,?1,?2,'Reader',?3,1,100,100)",
      )
        .bind(accountId, kind, kind === "connector" ? "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15" : null)
        .run()
      await context.env.DB.prepare(
        "INSERT INTO system_machine_credentials(id,principal_id,name,secret_hash,status,created_at,updated_at,last_used_at,expires_at) VALUES (?1,?2,'Reader credential',?3,'active',100,?4,?4,?5)",
      )
        .bind(
          credentialId,
          accountId,
          ["agent", "service", "connector"].indexOf(kind).toString(16).repeat(64),
          now.getTime(),
          now.getTime() + 60000,
        )
        .run()
      await context.env.DB.prepare(
        "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES (?2,?1,'6d947d9f-a028-4025-8113-1d4d9d300ea2',100)",
      )
        .bind(accountId, crypto.randomUUID())
        .run()
      const machineToken = await new SystemAccessTokenIssuer(secret).issue({
        accountId: zAccountId.parse(accountId),
        tokenVersion: 0,
        machineCredentialId: credentialId,
        now,
      })
      if (machineToken instanceof Error) {
        throw machineToken
      }
      const machineHeaders = { authorization: `Bearer ${machineToken}` }
      const machineResponse = await http.request(endpoint, { headers: machineHeaders }, environment)
      expect(machineResponse.status).toBe(200)
      expect(new Uint8Array(await machineResponse.arrayBuffer())).toEqual(captureBytes)
      await context.env.DB.prepare(
        "UPDATE system_machine_credentials SET status='revoked', revoked_at=?1 WHERE id=?2",
      )
        .bind(now.getTime(), credentialId)
        .run()
      expect((await http.request(endpoint, { headers: machineHeaders }, environment)).status).toBe(
        401,
      )
    }
    await execSql(
      context.env.DB,
      "DELETE FROM system_iam_role_permissions WHERE role_id = '6d947d9f-a028-4025-8113-1d4d9d300ea2'",
    )
    expect((await http.request(endpoint, { headers }, environment)).status).toBe(403)
    await execSql(
      context.env.DB,
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES ('8c7435a1-1641-435b-90f2-a437ade56f20','active',0,100,100); INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES ('88abcca4-7319-49cd-bcf3-468b4f6a5838','8c7435a1-1641-435b-90f2-a437ade56f20','human','Exporter',1,100,100); INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES ('a13faa42-3cc9-47ac-8400-e3d87f81a68d','record:exporter','custom','Exporter',100,100); INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES ('a13faa42-3cc9-47ac-8400-e3d87f81a68d','system:record:export'); INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES ('6367ff23-452a-4ff1-80db-73892719479a','8c7435a1-1641-435b-90f2-a437ade56f20','a13faa42-3cc9-47ac-8400-e3d87f81a68d',100)",
    )
    const exportToken = await new SystemAccessTokenIssuer(secret).issue({
      accountId: zAccountId.parse("8c7435a1-1641-435b-90f2-a437ade56f20"),
      tokenVersion: 0,
      now,
    })
    if (exportToken instanceof Error) {
      throw exportToken
    }
    const exportResponse = await http.request(
      `/system/preserved-records/${record.id}/content?action=export&purpose=archive&format=package`,
      { headers: { authorization: `Bearer ${exportToken}` } },
      environment,
    )
    expect(exportResponse.status).toBe(200)
    expect(exportResponse.headers.get("content-type")).toBe(
      "application/vnd.record-preservation+json",
    )
    expect(exportResponse.headers.get("cache-control")).toBe("no-store")
    const packageBytes = new Uint8Array(await exportResponse.arrayBuffer())
    const restoredPackage = await PreservedRecordPayloadValue.restore(packageBytes, record.source)
    if (restoredPackage instanceof Error) {
      throw restoredPackage
    }
    expect(restoredPackage.content.toBytes()).toEqual(captureBytes)
    expect(restoredPackage.source.sourceRevision).toBeNull()
    expect(restoredPackage.source.sourceRecordedAt).toBeNull()
    expect(
      (await http.request(`${endpoint}&format=package`, { headers }, environment)).status,
    ).toBe(400)
    const originalGet = bucket.get.bind(bucket)
    const expire = vi.spyOn(bucket, "get").mockImplementation(async (key) => {
      const object = await originalGet(key)
      clock.at = new Date(now.getTime() + 3600000)
      return object
    })
    try {
      expect(await reader.execute(request)).toBeInstanceOf(Error)
    } finally {
      expire.mockRestore()
      clock.at = now
    }
    await execSql(
      context.env.DB,
      "CREATE TRIGGER test_disclosure_audit_failure BEFORE INSERT ON system_audit_events WHEN NEW.action = 'system.record.disclosed' BEGIN SELECT RAISE(ABORT, 'test audit failure'); END;",
    )
    try {
      expect(await reader.execute(request)).toBeInstanceOf(Error)
    } finally {
      await execSql(context.env.DB, "DROP TRIGGER test_disclosure_audit_failure")
    }
    const revoke = vi.spyOn(bucket, "get").mockImplementation(async (key) => {
      const object = await originalGet(key)
      await execSql(context.env.DB, "UPDATE test_source_authority SET allowed = 0")
      return object
    })
    try {
      expect(await reader.execute(request)).toBeInstanceOf(Error)
    } finally {
      revoke.mockRestore()
    }
    await execSql(context.env.DB, "UPDATE test_source_authority SET allowed = 1")
    const revokedPolicy = PreservedRecordDisclosurePolicyEntity.create({
      ...disclosurePolicyFields(disclosure),
      revision: 2,
      status: "revoked",
      reason: "Withdraw disclosure",
      auditEventId: crypto.randomUUID(),
    })
    if (revokedPolicy instanceof Error) {
      throw revokedPolicy
    }
    const revocationAudit = SystemAuditEventEntity.restore({
      eventId: revokedPolicy.auditEventId,
      actorAccountId: ownerAccountId,
      action: "system.record.disclosure_policy.published",
      targetType: "system:record-disclosure-policy",
      targetId: revokedPolicy.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: JSON.stringify(disclosure),
      afterJson: JSON.stringify(revokedPolicy),
      metadataJson: null,
      occurredAtEpochMilliseconds: now.getTime(),
    })
    if (revocationAudit instanceof Error) {
      throw revocationAudit
    }
    const revokePolicy = vi.spyOn(bucket, "get").mockImplementation(async (key) => {
      const object = await originalGet(key)
      await context.env.DB.batch([
        ...prepareDisclosurePolicyRows(context, revokedPolicy, revocationAudit),
      ])
      return object
    })
    try {
      expect(await reader.execute(request)).toBeInstanceOf(Error)
      expect(revokePolicy).toHaveBeenCalledTimes(1)
    } finally {
      revokePolicy.mockRestore()
    }
    expect(
      await context.env.DB.prepare("SELECT count(*) AS count FROM system_audit_events").first<{
        count: number
      }>(),
    ).toEqual({ count: asAttachment ? 13 : 12 })
  },
)

test("25MiBの原記録を暗号化して準備し、保存実体から完全に読み戻せる", async () => {
  const bucket = new SystemAttachmentTestBucket()
  const context = await createAttachmentContext(bucket)
  const content = new Uint8Array(25 * 1024 * 1024)
  content[0] = 255
  content[content.length - 1] = 128
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", content))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
  const source = {
    sourceNamespace: "example-source",
    ownerContext: "sample-records",
    recordKind: "attachment",
    recordId: "original",
    formatId: "application/pdf",
    formatVersion: 1,
    sourceRevision: null,
    sourceRecordedAt: null,
    capturedAt: now.toISOString(),
    contentDigest: digest,
  }
  const attachment = await storeRecordContent(context, { source, content, now })
  expect(attachment.byteSize).toBeGreaterThan(content.byteLength)
  expect(attachment.byteSize).toBeLessThan(content.byteLength + 16 * 1024 + 8)
  const record = PreservedRecordEntity.create({
    id: crypto.randomUUID(),
    source: source,
    attachmentId: attachment.id,
    attachmentDigest: attachment.plaintextSha256,
    preservationId: crypto.randomUUID(),
    disclosurePolicyId: crypto.randomUUID(),
    disclosurePolicyRevision: 1,
    sourceAuthorizationRef: {
      context: "sample-records",
      kind: "export-grant",
      id: "grant",
      version: "1",
    },
    actorAccountId: ownerAccountId,
    finalizedAt: now.toISOString(),
    reason: "Preserve original",
    auditEventId: crypto.randomUUID(),
  })
  if (record instanceof Error) {
    throw record
  }
  await linkAttachment(context.env.DB, attachment.id, now)
  const verified = await new VerifyPreservedRecordContentAdapter(context).execute({
    options: context,
    record,
  })
  if (verified instanceof Error) {
    throw verified
  }
  const restored = verified.payload.content.toBytes()
  expect(restored.byteLength).toBe(content.byteLength)
  expect(restored[0]).toBe(255)
  expect(restored[restored.length - 1]).toBe(128)
  expect(bucket.size()).toBe(1)
})
