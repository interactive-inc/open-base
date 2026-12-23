import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions } from "@open-base/core/database/schema/commerce/purchase"
import { PurchaseEntity } from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import { PurchaseChangeValue } from "@open-base/core/commerce/purchase/domain/values/purchase-change.value"
import { orderingInputRules } from "@open-base/core/commerce/purchase/lib/ordering-input-rules"
import { purchaseFields } from "@open-base/core/commerce/purchase/lib/purchase-fields"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { z } from "zod"

/** 保存した購買の版。依頼の内容に、版ごとに導いた項目を足す。 */
const snapshotSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: purchaseFields.text,
    purpose: purchaseFields.note,
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: purchaseFields.text,
    contract: z
      .strictObject({ id: z.uuid(), revision: z.number().int().min(1).max(2147483647) })
      .nullable(),
    kind: z.enum(orderingInputRules.PURCHASE_KINDS),
    currency: z.string().regex(/^[A-Z]{3}$/),
    lines: z.array(purchaseFields.line).min(1).max(50),
    total_minor: purchaseFields.money,
    scale: purchaseFields.scale,
    notice: purchaseFields.notice.nullable(),
    receipts: z.array(purchaseFields.receipt).max(20),
    inspections: z.array(purchaseFields.inspection).max(20),
    nonconformities: z.array(purchaseFields.nonconformity).max(20),
    negotiations: z.array(purchaseFields.negotiation).max(20),
    payment: purchaseFields.payment.nullable(),
    status: z.enum(["requested", "ordered", "received", "redo", "accepted", "cancelled"]),
    change: purchaseFields.change,
    reason: purchaseFields.note,
    requested_by: z.uuid(),
    approval: z
      .strictObject({
        application_number: z.number().int().positive(),
        request_revision: z.number().int().positive(),
        total_minor: z.number().int().nonnegative(),
      })
      .nullable(),
    rule: z
      .strictObject({
        version: z.iso.date(),
        subcontract_act: z.boolean(),
        freelance_act: z.boolean(),
        payment_limit_days: z.number().int().positive().nullable(),
        required_items: z.array(z.enum(orderingInputRules.NOTICE_ITEMS)),
      })
      .nullable(),
    payment_limit_on: z.iso.date().nullable(),
    payment_deadline_on: z.iso.date().nullable(),
    notice_digest: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
  })
  .refine(PurchaseChangeValue.isConsistent, "inconsistent purchase")

type PurchaseSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: purchaseCatalogRevisions, target: "purchase" }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

export class PurchaseRepository {
  static revisionOf(entity: PurchaseEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      purpose: entity.purpose,
      counterparty_id: entity.counterpartyId,
      counterparty_revision: entity.counterpartyRevision,
      counterparty_name: entity.counterpartyName,
      contract: entity.contract,
      kind: entity.kind,
      currency: entity.currency,
      lines: entity.lines,
      total_minor: entity.totalMinor,
      scale: entity.scale,
      notice: entity.notice,
      receipts: entity.receipts,
      inspections: entity.inspections,
      nonconformities: entity.nonconformities,
      negotiations: entity.negotiations,
      payment: entity.payment,
      status: entity.status,
      change: entity.change,
      reason: entity.reason,
      requested_by: entity.requestedBy,
      approval: entity.approval,
      rule: entity.rule,
      payment_limit_on: entity.paymentLimitOn,
      payment_deadline_on: entity.paymentDeadlineOn,
      notice_digest: entity.noticeDigest,
    }
  }

  constructor(private readonly c: Context) {}

  /**
   * `due_by` を指定すると、支払いを記録していない発注のうち、支払期日かその上限がその日までの
   * 最新版だけを返す。依頼中の版には申請の本文にする `approval_payload` を付ける。
   */
  async list(query: CatalogQuery & { due_by?: string }) {
    const rows = await this.c.var.revisions.read<PurchaseSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.counterparty_id')=${search}`,
        scope:
          query.due_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.payment_deadline_on')<=${query.due_by}`,
      },
      query,
    )

    return rows.map((row) => {
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const command = PurchaseEntity.commandOf(
        snapshotSchema.parse({ ...snapshot, expected_revision: revision - 1 }),
      )

      return { ...row, approval_payload: PurchaseEntity.approvalPayload(command) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(purchaseCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  save(purchase: PurchaseEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: PurchaseRepository.revisionOf(purchase),
      key,
    })
  }
}
