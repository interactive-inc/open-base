import type { Context } from "@open-base/core/lib/database/execution-context"
import { createContext } from "@open-base/core/lib/database/create-context"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"
import { StoreAttachment } from "@open-base/core/attachment/attachment/application/store-attachment"
import { storeTestAttachment } from "@tests/system/store-test-attachment.test-support"
import { ScanAttachment } from "@open-base/core/attachment/attachment/application/scan-attachment"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { AttachmentInspectionAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-inspection.adapter"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"
import { StaticAttachmentContentScannerAdapter } from "@open-base/core/attachment/attachment/test/static-attachment-content-scanner.test-support"
import type { AttachmentContentScanner } from "@open-base/core/attachment/attachment/domain/services/attachment-content-scanner.service"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import * as attachmentTables from "@open-base/core/database/schema/attachment/attachment"
import * as coreTables from "@open-base/core/database/schema/access/identity/system-core"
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
    bucket,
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
  context: Context & Parameters<StoreAttachment["execute"]>[0]["storage"],
  content: Uint8Array<ArrayBuffer> = new TextEncoder().encode("%PDF-1.7 receipt"),
) {
  const stored = await storeTestAttachment(context, {
    storage: context,
    ownerAccountId,
    fileName: "receipt.pdf",
    contentType: "application/pdf",
    content,
    now,
  })
  if (stored instanceof Error) {
    throw stored
  }
  return stored
}

async function rescan(
  context: Awaited<ReturnType<typeof createAttachmentContext>>,
  attachmentId: string,
  scanner: AttachmentContentScanner,
) {
  const scanned = await new ScanAttachment(context, {
    attachments: new AttachmentRepository(context),
    inspection: new AttachmentInspectionAdapter(context),
  }).execute({ scanner, storage: context, attachmentId, now: later })
  if (scanned instanceof Error) {
    throw scanned
  }
  return scanned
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

    expect(stored.scanState).toBe("clean")
    expect(scanner.calls).toHaveLength(1)
    expect(scanner.calls[0]?.plaintextSha256).toBe(stored.plaintextSha256)

    const prepared = await prepareEvidence(context, stored.id)
    if (prepared instanceof Error) {
      throw prepared
    }
    expect(prepared.scans).toEqual([{ id: stored.id, state: "clean" }])
    await context.env.DB.batch([...prepared.guards, ...prepared.effects])

    const row = await new AttachmentRepository(context).findById(stored.id)
    expect(row instanceof Error ? row : row?.status).toBe("linked")
  })

  test("infected と failed の添付は紐付けを拒否する", async () => {
    for (const [result, state] of [
      [{ verdict: "infected", reasonCode: "signature" }, "infected"],
      [new Error("timeout"), "failed"],
    ] as const) {
      const context = await createAttachmentContext({
        scanner: new StaticAttachmentContentScannerAdapter(result),
      })
      const stored = await store(context)
      expect(stored.scanState).toBe(state)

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
    expect(stored.scanState).toBe("failed")

    expect(stored.scanReasonCode).toBe("scanner_unavailable")

    const rescanned = await rescan(
      context,
      stored.id,
      new StaticAttachmentContentScannerAdapter({ verdict: "clean" }),
    )
    expect(rescanned).toMatchObject({ scanState: "clean", scanReasonCode: null, scannedAt: later })

    // clean は変えず、検査し直しても同じ添付を返す。
    const again = await rescan(
      context,
      stored.id,
      new StaticAttachmentContentScannerAdapter({ verdict: "infected" }),
    )
    expect(again).toEqual(rescanned)
  })

  test("検査器には保存した本体を流し、壊れていれば途中で失敗させて clean にしない", async () => {
    const lengths: number[] = []
    const reading: AttachmentContentScanner = {
      scan: async (input) => {
        lengths.push((await new Response(input.content).arrayBuffer()).byteLength)

        return { verdict: "clean" }
      },
    }
    const content = new Uint8Array(1024 * 1024 + 5).fill(7)
    const stored = await store(await createAttachmentContext({ scanner: reading }), content)
    expect(stored.scanState).toBe("clean")
    expect(lengths).toEqual([content.byteLength])

    const unread = await createAttachmentContext()
    const { id, objectKey } = await store(unread, content)
    const broken = new Uint8Array(unread.bucket.storedBytes(objectKey) ?? [])
    broken[broken.byteLength - 1] = (broken.at(-1) ?? 0) ^ 1

    // 最初のかたまりが読めても、最後まで読めなければ検査の失敗にする。
    await unread.bucket.put(objectKey, broken)
    expect(await rescan(unread, id, reading)).toMatchObject({
      scanState: "failed",
      scanReasonCode: "scanner_unavailable",
    })
    expect(lengths).toHaveLength(1)

    // 本体を読み始められなければ、結果を付けずに pending のまま残す。
    await unread.bucket.delete(objectKey)
    await expect(rescan(unread, id, reading)).rejects.toMatchObject({
      code: "attachment_object_missing",
    })
    expect(await new AttachmentRepository(unread).findById(id)).toMatchObject({
      scanState: "pending",
    })
  })

  test("検査器も明示の設定も無ければ pending のまま取り出しと紐付けを拒否する", async () => {
    const context = await createAttachmentContext()
    const stored = await store(context)
    expect(stored.scanState).toBe("pending")

    const prepared = await prepareEvidence(context, stored.id)
    expect(prepared instanceof SystemAttachmentError ? prepared.code : null).toBe(
      "attachment_scan_pending",
    )
  })

  test("検査を構成しない明示の下では unscanned として紐付けを許し、状態を返す", async () => {
    const context = await createAttachmentContext({ notConfigured: "true" })
    const stored = await store(context)
    expect(stored.scanState).toBe("unscanned")

    const prepared = await prepareEvidence(context, stored.id)
    if (prepared instanceof Error) {
      throw prepared
    }
    expect(prepared.scans).toEqual([{ id: stored.id, state: "unscanned" }])

    // 後で検査器を構成した配備は、unscanned を検査し直せる。
    const rescanned = await rescan(
      context,
      stored.id,
      new StaticAttachmentContentScannerAdapter({ verdict: "infected" }),
    )
    expect(rescanned.scanState).toBe("infected")
    expect(await prepareEvidence(context, stored.id)).toBeInstanceOf(SystemAttachmentError)
  })

  test("設定が true と false 以外なら預からない", async () => {
    const context = await createAttachmentContext({ notConfigured: "yes" })
    const stored = await storeTestAttachment(context, {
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

  test("検査の結果は、直に書き換えても clean と infected から動かない", async () => {
    const context = await createAttachmentContext({
      scanner: new StaticAttachmentContentScannerAdapter({ verdict: "clean" }),
    })
    const stored = await store(context)
    await expect(
      context.env.DB.prepare(
        "UPDATE system_attachments SET scan_state = 'pending', scanned_at = NULL WHERE id = ?",
      )
        .bind(stored.id)
        .run(),
    ).rejects.toThrow(/attachment_scan_transition_invalid/)
  })

  test("検査の間に別の検査が結果を付けたら、上書きせずに断る", async () => {
    const context = await createAttachmentContext()
    const stored = await store(context)
    const racing: AttachmentContentScanner = {
      scan: async () => {
        await rescan(
          context,
          stored.id,
          new StaticAttachmentContentScannerAdapter({ verdict: "infected", reasonCode: "found" }),
        )
        return { verdict: "clean" }
      },
    }

    await expect(rescan(context, stored.id, racing)).rejects.toMatchObject({
      code: "attachment_changed",
    })
    expect(await new AttachmentRepository(context).findById(stored.id)).toMatchObject({
      scanState: "infected",
      scanReasonCode: "found",
    })
  })
})
