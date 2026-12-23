import { StoreEncryptedAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/store-encrypted-attachment.adapter"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createContext } from "@open-base/core/lib/database/create-context"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"
import { StoreAttachment } from "@open-base/core/system/attachment/application/store-attachment"
import { ScanAttachment } from "@open-base/core/system/attachment/application/scan-attachment"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import { AttachmentScanAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-scan.adapter"
import { RequireAttachmentContent } from "@open-base/core/system/attachment/interface/queries/require-attachment-content"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"
import { StaticAttachmentContentScannerAdapter } from "@open-base/core/system/attachment/test/static-attachment-content-scanner.test-support"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/lib/system-context"
import type {
  AttachmentContentScanner,
  SystemAttachmentScanContext,
} from "@open-base/core/system/attachment/lib/attachment-content-scanner"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import * as attachmentTables from "@open-base/core/database/schema/system/attachment"
import * as coreTables from "@open-base/core/database/schema/system/identity/system-core"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"

const ownerAccountId = testAccountId("acc_scan_owner")
const now = new Date("2026-08-20T09:00:00.000Z")
const later = new Date("2026-08-20T10:00:00.000Z")

async function createAttachmentContext(
  input: Readonly<{ scanner?: AttachmentContentScanner; notConfigured?: string }> = {},
) {
  const db = await createLocalD1Database()
  const bucket = new SystemAttachmentTestBucket()
  return {
    var: {
      ...createContext(db).var,
      database: drizzle(db, { schema: { ...coreTables, ...attachmentTables } }),
      ...(input.scanner === undefined ? {} : { attachmentScanner: input.scanner }),
    },
    env: {
      DB: db,
      ATTACHMENTS: bucket as unknown as R2Bucket,
      ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
      ...(input.notConfigured === undefined
        ? {}
        : { ATTACHMENT_SCAN_NOT_CONFIGURED: input.notConfigured }),
    },
  }
}

async function store(
  context: Context & SystemAttachmentStorageContext & SystemAttachmentScanContext,
) {
  const stored = await new StoreAttachment(context, {
    writer: new StoreEncryptedAttachmentAdapter(context),
  }).execute({
    storage: context,
    ownerAccountId,
    fileName: "receipt.pdf",
    contentType: "application/pdf",
    content: new TextEncoder().encode("%PDF-1.7 receipt"),
    now,
  })
  if (stored instanceof Error) {
    throw stored
  }
  return stored
}

async function prepareEvidence(context: Context, id: string) {
  return new SystemAttachmentEvidence(context).prepare({
    attachmentIds: [id],
    ownerAccountId,
    linkedAttachmentIds: new Set(),
    at: later,
  })
}

describe("添付の内容の検査", () => {
  test("検査器が clean を返した添付だけを証拠として紐付けられる", async () => {
    const scanner = new StaticAttachmentContentScannerAdapter({ verdict: "clean" })
    const context = await createAttachmentContext({ scanner })
    const stored = await store(context)

    expect(stored.scan).toBe("clean")
    expect(scanner.calls).toHaveLength(1)
    expect(scanner.calls[0]?.plaintextSha256).toBe(stored.plaintextSha256)

    const prepared = await prepareEvidence(context, stored.id)
    if (prepared instanceof Error) {
      throw prepared
    }
    expect(prepared.scans).toEqual([{ id: stored.id, state: "clean" }])
    await context.env.DB.batch([...prepared.guards, ...prepared.effects])

    const row = await new AttachmentAdapter(context).findById(stored.id)
    expect(row instanceof Error ? row : row?.status).toBe("linked")
  })

  test("infected と failed の添付は紐付けも内容の読み取りも拒否する", async () => {
    for (const [result, state] of [
      [{ verdict: "infected", reasonCode: "signature" }, "infected"],
      [new Error("timeout"), "failed"],
    ] as const) {
      const context = await createAttachmentContext({
        scanner: new StaticAttachmentContentScannerAdapter(result),
      })
      const stored = await store(context)
      expect(stored.scan).toBe(state)

      const prepared = await prepareEvidence(context, stored.id)
      expect(prepared).toBeInstanceOf(SystemAttachmentError)
      expect(prepared instanceof SystemAttachmentError ? prepared.code : null).toBe(
        `attachment_scan_${state}`,
      )

      // 紐付けの状態の変更は trigger も拒否する。
      await expect(
        context.env.DB.prepare(
          "UPDATE system_attachments SET status = 'linked', linked_at = ? WHERE id = ?",
        )
          .bind(later.getTime(), stored.id)
          .run(),
      ).rejects.toThrow(/attachment_scan_not_accepted/)

      // 検査を通らない添付が紐付いていても、内容は読ませない。
      await context.env.DB.prepare("DROP TRIGGER system_attachment_scans_link_guard").run()
      await context.env.DB.prepare(
        "UPDATE system_attachments SET status = 'linked', linked_at = ? WHERE id = ?",
      )
        .bind(later.getTime(), stored.id)
        .run()
      const row = await new AttachmentAdapter(context).findById(stored.id)
      if (row instanceof Error || row === null) {
        throw new Error("行が無い")
      }
      expect(row.status).toBe("linked")
      await expect(
        new RequireAttachmentContent(context).prepare(row, later).first(),
      ).rejects.toThrow(/attachment_read_content_changed/)
    }
  })

  test("検査器の例外は failed にし、検査し直すと結果へ進む", async () => {
    const throwing: AttachmentContentScanner = {
      scan: async () => {
        throw new Error("scanner down")
      },
    }
    const context = await createAttachmentContext({ scanner: throwing })
    const stored = await store(context)
    expect(stored.scan).toBe("failed")

    const failed = await new AttachmentScanAdapter(context).find(stored.id)
    expect(failed instanceof Error ? failed : failed?.reasonCode).toBe("scanner_unavailable")

    const rescanned = await new ScanAttachment(context, {
      attachments: new AttachmentAdapter(context),
      scans: new AttachmentScanAdapter(context),
      objects: new AttachmentObjectAdapter(context),
    }).execute({
      storage: {
        ...context,
        var: {
          ...context.var,
          attachmentScanner: new StaticAttachmentContentScannerAdapter({ verdict: "clean" }),
        },
      },
      attachmentId: stored.id,
      now: later,
    })
    if (rescanned instanceof Error) {
      throw rescanned
    }
    expect(rescanned.state).toBe("clean")
    expect(rescanned.revision).toBe(4)

    // clean は変えず、再送しても同じ版を返す。
    const again = await new ScanAttachment(context, {
      attachments: new AttachmentAdapter(context),
      scans: new AttachmentScanAdapter(context),
      objects: new AttachmentObjectAdapter(context),
    }).execute({
      storage: {
        ...context,
        var: {
          ...context.var,
          attachmentScanner: new StaticAttachmentContentScannerAdapter({ verdict: "infected" }),
        },
      },
      attachmentId: stored.id,
      now: later,
    })
    if (again instanceof Error) {
      throw again
    }
    expect(again).toEqual(rescanned)
  })

  test("検査器も明示の設定も無ければ pending のまま取り出しと紐付けを拒否する", async () => {
    const context = await createAttachmentContext()
    const stored = await store(context)
    expect(stored.scan).toBe("pending")

    const prepared = await prepareEvidence(context, stored.id)
    expect(prepared instanceof SystemAttachmentError ? prepared.code : null).toBe(
      "attachment_scan_pending",
    )

    const rescan = await new ScanAttachment(context, {
      attachments: new AttachmentAdapter(context),
      scans: new AttachmentScanAdapter(context),
      objects: new AttachmentObjectAdapter(context),
    }).execute({
      storage: context,
      attachmentId: stored.id,
      now: later,
    })
    expect(rescan instanceof SystemAttachmentError ? rescan.code : null).toBe(
      "attachment_scanner_unconfigured",
    )
  })

  test("検査を構成しない明示の下では unscanned として紐付けを許し、状態を返す", async () => {
    const context = await createAttachmentContext({ notConfigured: "true" })
    const stored = await store(context)
    expect(stored.scan).toBe("unscanned")

    const prepared = await prepareEvidence(context, stored.id)
    if (prepared instanceof Error) {
      throw prepared
    }
    expect(prepared.scans).toEqual([{ id: stored.id, state: "unscanned" }])

    // 後で検査器を構成した配備は、unscanned を検査し直せる。
    const rescanned = await new ScanAttachment(context, {
      attachments: new AttachmentAdapter(context),
      scans: new AttachmentScanAdapter(context),
      objects: new AttachmentObjectAdapter(context),
    }).execute({
      storage: {
        ...context,
        var: {
          ...context.var,
          attachmentScanner: new StaticAttachmentContentScannerAdapter({ verdict: "infected" }),
        },
      },
      attachmentId: stored.id,
      now: later,
    })
    if (rescanned instanceof Error) {
      throw rescanned
    }
    expect(rescanned.state).toBe("infected")
    expect(await prepareEvidence(context, stored.id)).toBeInstanceOf(SystemAttachmentError)
  })

  test("設定が true と false 以外なら預からない", async () => {
    const context = await createAttachmentContext({ notConfigured: "yes" })
    const stored = await new StoreAttachment(context, {
      writer: new StoreEncryptedAttachmentAdapter(context),
    }).execute({
      storage: context,
      ownerAccountId,
      fileName: "receipt.pdf",
      contentType: "application/pdf",
      content: new TextEncoder().encode("%PDF-1.7 receipt"),
      now,
    })
    expect(stored instanceof SystemAttachmentError ? stored.code : null).toBe(
      "attachment_scan_setting_invalid",
    )
  })

  test("状態の遷移は版を一つずつ進め、clean と infected を変えない", async () => {
    const context = await createAttachmentContext({
      scanner: new StaticAttachmentContentScannerAdapter({ verdict: "clean" }),
    })
    const stored = await store(context)
    await expect(
      context.env.DB.prepare(
        "UPDATE system_attachment_scans SET state = 'pending', revision = revision + 1 WHERE attachment_id = ?",
      )
        .bind(stored.id)
        .run(),
    ).rejects.toThrow(/attachment_scan_transition_invalid/)
    await expect(
      context.env.DB.prepare(
        "INSERT INTO system_attachment_scans (attachment_id, state, revision, updated_at) VALUES (?, 'clean', 1, 0)",
      )
        .bind(crypto.randomUUID())
        .run(),
    ).rejects.toThrow()
  })
})
