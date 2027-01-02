import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { ReadSupplierContractLimit } from "@open-base/core/contract/contract/interface/queries/read-supplier-contract-limit"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, sql } from "drizzle-orm"
import { purchaseCatalogRevisions } from "@open-base/core/database/schema/procurement/purchase"
import { JournalDrafts } from "@open-base/core/ledger/journal/interface/operations/journal-drafts"
import type { PurchaseJournalService } from "@open-base/core/procurement/purchase/domain/services/purchase-journal.service"
import { PurchaseEntity } from "@open-base/core/procurement/purchase/domain/entities/purchase.entity"
import { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"
import { PurchaseRuleValue } from "@open-base/core/procurement/purchase/domain/values/purchase-rule.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { z } from "zod"

const paymentMethod = z.enum([
  "bank_transfer",
  "account_transfer",
  "cash",
  "electronic_record_claim",
  "factoring",
  "other",
])
const noticeItem = z.enum([
  "delivery_due_on",
  "delivery_place",
  "inspection_due_on",
  "payment_due_on",
  "payment_method",
])

/** 保存した版のJSONの形。依頼の内容に、版ごとに導いた項目を足す。`expected_revision` は一つ前の版の番号を表す。 */
const freelanceParty = z
  .strictObject({
    form: z.enum(["individual", "corporation"]),
    officers: z.number().int().nonnegative(),
    uses_employees: z.boolean(),
    evidence_revision: z.string().trim().min(1).max(200),
  })
  .refine((party) => (party.form === "individual" ? party.officers === 0 : party.officers >= 1))

const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  purpose: z.string(),
  counterparty_id: z.string(),
  counterparty_revision: z.number(),
  counterparty_name: z.string(),
  recipient_person_id: z.string().optional(),
  contract: z.strictObject({ id: z.string(), revision: z.number() }).nullable(),
  kind: z.enum([
    "goods",
    "manufacturing",
    "repair",
    "transport",
    "program",
    "processing",
    "information",
    "service",
  ]),
  currency: z.string(),
  lines: z.array(
    z.strictObject({
      description: z.string(),
      quantity: z.number(),
      unit: z.string().nullable(),
      unit_minor: z.number(),
      amount_minor: z.number(),
      project_id: z.string().optional(),
      organization_id: z.string().optional(),
      item_id: z.string().optional(),
      tax_category: z.string().optional(),
    }),
  ),
  total_minor: z.number(),
  scale: z.strictObject({
    self_capital_yen: z.number().nullable(),
    freelance: z.strictObject({ self: freelanceParty, supplier: freelanceParty }).optional(),
    self_employees: z.number().nullable(),
    supplier_capital_yen: z.number().nullable(),
    supplier_employees: z.number().nullable(),
    supplier_declared_on: z.string().nullable(),
    supplier_declaration: z.string().nullable(),
  }),
  notice: z
    .strictObject({
      ordered_on: z.string(),
      buyer_name: z.string(),
      delivery_due_on: z.string().nullable(),
      delivery_place: z.string().nullable(),
      inspects: z.boolean(),
      inspection_due_on: z.string().nullable(),
      payment_due_on: z.string().nullable(),
      payment_method: paymentMethod.nullable(),
      payment_note: z.string().nullable(),
      pending: z.array(
        z.strictObject({ item: noticeItem, reason: z.string(), scheduled_on: z.string() }),
      ),
      delivery: z.enum(["electronic", "paper"]),
      notified_on: z.string(),
    })
    .nullable(),
  receipts: z.array(
    z.strictObject({
      received_on: z.string(),
      note: z.string().nullable(),
      quantities: z.array(z.number()).optional(),
    }),
  ),
  inspections: z.array(
    z.strictObject({
      inspected_on: z.string(),
      result: z.enum(["accepted", "rejected"]),
      note: z.string().nullable(),
    }),
  ),
  nonconformities: z.array(z.strictObject({ notified_on: z.string(), description: z.string() })),
  negotiations: z.array(
    z.strictObject({
      requested_on: z.string(),
      request: z.string(),
      responded_on: z.string().nullable(),
      response: z.string().nullable(),
      outcome: z.enum(["accepted", "partially_accepted", "declined"]).nullable(),
    }),
  ),
  payment: z
    .strictObject({
      parts: z
        .array(
          z.strictObject({
            paid_on: z.string(),
            amount_minor: z.number(),
            method: paymentMethod,
            note: z.string().nullable(),
          }),
        )
        .optional(),
      paid_on: z.string(),
      amount_minor: z.number(),
      method: paymentMethod,
      note: z.string().nullable(),
    })
    .nullable(),
  status: z.enum(["requested", "ordered", "received", "redo", "accepted", "cancelled"]),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("requested") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({ type: z.literal("ordered"), application_number: z.number().nullable() }),
    z.strictObject({ type: z.literal("amended"), agreed_on: z.string() }),
    z.strictObject({ type: z.literal("received") }),
    z.strictObject({ type: z.literal("inspected") }),
    z.strictObject({ type: z.literal("nonconformity_notified") }),
    z.strictObject({ type: z.literal("negotiation_requested") }),
    z.strictObject({ type: z.literal("negotiation_responded") }),
    z.strictObject({ type: z.literal("paid") }),
    z.strictObject({ type: z.literal("corrected") }),
    z.strictObject({ type: z.literal("cancelled") }),
  ]),
  reason: z.string(),
  requested_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: z.number().int().positive().nullable(),
      request_revision: z.number().int().positive(),
      total_minor: z.number().int().nonnegative(),
    })
    .nullable(),
  rule: z
    .strictObject({
      version: z.string(),
      subcontract_act: z.boolean(),
      freelance_act: z.boolean(),
      payment_limit_days: z.number().nullable(),
      required_items: z.array(noticeItem),
    })
    .nullable(),
  payment_limit_on: z.string().nullable(),
  payment_deadline_on: z.string().nullable(),
  notice_digest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
})

const storage = { table: purchaseCatalogRevisions, target: "purchase" }

/** 仕訳の下書きの保存をデータベースのtriggerが拒否した理由。 */
const JOURNAL_FAILURES = ["journal_source_taken", "journal_account_invalid"] as const

export class PurchaseRepository {
  constructor(private readonly c: Context) {}

  /**
   * `due_by` を指定すると、支払いを記録していない発注のうち、支払期日かその上限がその日までの
   * 最新版だけを返す。依頼中の版には申請の本文にする `approval_payload` を付ける。
   */
  async list(
    query: CatalogQuery & { due_by?: string; pending_by?: string; inspection_by?: string },
  ) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.counterparty_id')=${search}`,
        scope: and(
          query.due_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.payment_deadline_on')<=${query.due_by}`,
          query.pending_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.status')<>'cancelled' AND
           EXISTS(SELECT 1 FROM json_each(current.snapshot_json,'$.notice.pending') item WHERE json_extract(item.value,'$.scheduled_on')<=${query.pending_by})`,
          query.inspection_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.status')='received'
            AND json_array_length(current.snapshot_json,'$.receipts')>json_array_length(current.snapshot_json,'$.inspections')
            AND json_extract(current.snapshot_json,'$.notice.inspection_due_on')<=${query.inspection_by}`,
        ),
      },
      query,
    )

    return rows.map((row) => {
      const purchase = this.restore({
        ...omitKeys(row, [
          "record_id",
          "revision",
          "actor_account_id",
          "recorded_at",
          "request_id",
        ]),
        expected_revision: row.revision - 1,
      })

      return {
        ...row,
        approval_payload: purchase.version.approvalPayload,
        remaining_acceptance_quantities: purchase.version.remainingQuantities,
      }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(purchaseCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(JSON.parse(loaded.replay.snapshot_json)) : null,
      latest: loaded.current ? this.restore(JSON.parse(loaded.current.snapshot_json)) : null,
      recordedAt: loaded.current?.recorded_at ?? null,
    }
  }

  /** 版を一つ足す。`journal` は同じバッチで作る仕訳の下書きで、作らない版では null。 */
  async save(
    purchase: PurchaseEntity,
    key: string,
    journal: ReturnType<PurchaseJournalService["draft"]>,
    inputTax: Parameters<JournalDrafts["prepare"]>[2] = null,
  ) {
    const references: D1PreparedStatement[] = []

    if (purchase.needsContractLimit) {
      const contract = purchase.version.contract
      const notice = purchase.version.notice

      if (!contract || !notice) {
        return new ConflictError("purchase_approval_required")
      }

      const limit = await new ReadSupplierContractLimit(this.c).execute({
        id: contract.id,
        revision: contract.revision,
        supplierId: purchase.version.counterparty_id,
        currency: purchase.version.currency,
        orderedOn: notice.ordered_on,
        today: this.c.var.revisions.today,
      })

      if (!limit) {
        return new ConflictError("purchase_approval_required")
      }

      // 人が承認した発注も含め、同じ契約の最新の発注額だけを数える。再増額のときは自分を新額で置き換える。
      // 非負の整数の和は安全な整数を超えたら必ず上限超過。total ならその先でも整数の桁あふれを起こさない。
      const within = sql`(SELECT total(json_extract(p.snapshot_json,'$.total_minor'))<=${limit.amount - purchase.version.total_minor}
          AND count(*) FILTER (WHERE json_extract(p.snapshot_json,'$.currency') IS NOT ${purchase.version.currency})=0
        FROM ${purchaseCatalogRevisions} p
        WHERE json_extract(p.snapshot_json,'$.contract.id')=${contract.id}
          ${limit.cycle ? sql`AND json_extract(p.snapshot_json,'$.notice.ordered_on')>=${limit.cycle.from}` : sql``}
          ${limit.cycle?.next ? sql`AND json_extract(p.snapshot_json,'$.notice.ordered_on')<${limit.cycle.next}` : sql``}
          AND p.record_id<>${purchase.id}
          AND json_extract(p.snapshot_json,'$.status') NOT IN ('requested','cancelled')
          AND p.revision=(SELECT max(revision) FROM ${purchaseCatalogRevisions} WHERE record_id=p.record_id))`

      if (!(await checkCondition(this.c.env.DB, within))) {
        return new ConflictError("purchase_approval_required")
      }

      references.push(limit.guard, batchGuard(this.c.env.DB, within))
    }

    const draft = journal ? await new JournalDrafts(this.c).prepare(journal, key, inputTax) : null

    if (draft instanceof ApplicationError) {
      const replayed = await this.load(purchase.id, key)

      return replayed.replay?.version.equals(purchase.version)
        ? { id: purchase.id, revision: purchase.revision }
        : draft
    }

    const saved = await this.c.var.revisions.save(storage, {
      command: this.toRow(purchase),
      key,
      references,
      after: draft?.statements ?? [],
    })

    if (saved instanceof ConflictError && saved.cause instanceof Error) {
      const message = saved.cause.message
      const failure = JOURNAL_FAILURES.find((code) => message.includes(code))

      return failure ? new ConflictError(failure, undefined, { cause: saved }) : saved
    }

    return saved
  }

  private toRow(purchase: PurchaseEntity): z.infer<typeof rowSchema> {
    return {
      id: purchase.id,
      expected_revision: purchase.version.expected_revision,
      name: purchase.version.name,
      purpose: purchase.version.purpose,
      counterparty_id: purchase.version.counterparty_id,
      counterparty_revision: purchase.version.counterparty_revision,
      counterparty_name: purchase.version.counterparty_name,
      recipient_person_id: purchase.version.recipient_person_id,
      contract: purchase.version.contract,
      kind: purchase.version.kind,
      currency: purchase.version.currency,
      lines: purchase.version.lines,
      total_minor: purchase.version.total_minor,
      scale: purchase.version.scale,
      notice: purchase.version.notice,
      receipts: purchase.version.receipts,
      inspections: purchase.version.inspections,
      nonconformities: purchase.version.nonconformities,
      negotiations: purchase.version.negotiations,
      payment: purchase.version.payment,
      status: purchase.version.status,
      change: purchase.version.change,
      reason: purchase.version.reason,
      requested_by: purchase.requestedBy,
      approval: purchase.approval,
      rule: purchase.rule,
      payment_limit_on: purchase.paymentLimitOn,
      payment_deadline_on: purchase.paymentDeadlineOn,
      notice_digest: purchase.noticeDigest,
    }
  }

  private restore(json: unknown) {
    const row = rowSchema.parse(json)

    const purchase = new PurchaseEntity({
      version: new PurchaseChangeValue(
        omitKeys(row, [
          "requested_by",
          "approval",
          "rule",
          "payment_limit_on",
          "payment_deadline_on",
          "notice_digest",
        ]),
      ),
      requestedBy: row.requested_by,
      approval: row.approval,
      rule: row.rule && new PurchaseRuleValue(row.rule),
      noticeDigest: row.notice_digest,
    })

    // 期日は版から導けるので、保存した値と違えば壊れた記録として扱う。
    if (
      purchase.paymentLimitOn !== row.payment_limit_on ||
      purchase.paymentDeadlineOn !== row.payment_deadline_on
    ) {
      throw new Error("inconsistent purchase")
    }

    return purchase
  }
}
