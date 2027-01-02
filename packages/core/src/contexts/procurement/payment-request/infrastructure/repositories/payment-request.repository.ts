import { IsBankAccountPayable } from "@open-base/core/party/bank-account/interface/queries/is-bank-account-payable"
import { ArePurchasesPayable } from "@open-base/core/procurement/purchase/interface/queries/are-purchases-payable"
import { ReadPurchasePayments } from "@open-base/core/procurement/purchase/interface/queries/read-purchase-payments"
import { PaymentReconciliationService } from "@open-base/core/procurement/payment-request/domain/services/payment-reconciliation.service"
import { z } from "zod"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { paymentRequestRevisions as requests } from "@open-base/core/database/schema/procurement/payment-request"
import { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"
import { PaymentRequestEntity } from "@open-base/core/procurement/payment-request/domain/entities/payment-request.entity"
import { PaymentRequestEvidenceAdapter } from "@open-base/core/procurement/payment-request/infrastructure/adapters/payment-request-evidence.adapter"
import { ReadBankAccountVersions } from "@open-base/core/party/bank-account/interface/queries/read-bank-account-versions"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { omitKeys } from "@open-base/core/lib/utils"

/** 指した記録の、ある版。 */
const pointerSchema = z.strictObject({ id: z.string(), revision: z.number() })

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  payee: z.strictObject({ name: z.string(), counterparty: pointerSchema.nullable() }),
  currency: z.string(),
  amount_minor: z.number(),
  issued_on: z.string(),
  installments: z
    .array(z.strictObject({ due_on: z.iso.date(), amount_minor: z.number().int().positive() }))
    .min(2)
    .optional(),
  due_on: z.string(),
  method: z
    .enum([
      "bank_transfer",
      "account_transfer",
      "cash",
      "electronic_record_claim",
      "factoring",
      "other",
    ])
    .nullable(),
  bank_account: pointerSchema.nullable(),
  purchase_ids: z.array(z.string()),
  evidence: z.array(
    z.strictObject({
      attachment_id: z.string(),
      sha256: z.string(),
      file_name: z.string(),
      content_type: z.string(),
      byte_size: z.number(),
      form: z.enum(["electronic", "scan"]),
      received_on: z.string(),
    }),
  ),
  note: z.string().nullable(),
  status: z.enum(["draft", "approved", "voided", "discarded"]),
  application_number: z.number().nullable(),
  reason: z.string(),
  requested_by: z.string(),
})

const storage = { table: requests, target: "payment_request" }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(requests, "current")

type PaymentRequestQuery = CatalogQuery &
  Readonly<{
    counterparty_id?: string
    purchase_id?: string
    status?: z.infer<typeof rowSchema>["status"]
    /** 支払の期日の範囲。渡すと、期日の順に並べる。 */
    due_scope?: "any"
    reconcile?: "purchases"
    due_from?: string
    due_by?: string
    /** 請求書の日付の範囲。 */
    from?: string
    to?: string
    min_minor?: number
    max_minor?: number
    /** 依頼した人。全ての依頼を読めない人には、入口がその人自身を渡す。 */
    requested_by?: string
  }>

export class PaymentRequestRepository {
  constructor(private readonly c: Context) {}

  /**
   * 支払依頼の版を一覧する。期日で絞ると期日の順に、ほかは識別子の順に並べる。検索語は依頼の名前と相手の名前の一部に一致
   * させる。申請できる版には、承認に回す本文を付ける。口座を指した版の本文には番号が入るので、口座を読めない人には付けない。
   */
  async list(query: PaymentRequestQuery, readsBankAccounts: boolean, readsPurchases = false) {
    const isByDue = query.due_from !== undefined || query.due_by !== undefined

    const matchingDue =
      isByDue && query.due_scope === "any" && query.due_from
        ? sql`CASE WHEN json_type(current.snapshot_json,'$.installments') IS NULL
          THEN CASE WHEN ${this.at("$.due_on")} BETWEEN ${query.due_from ?? "0000-01-01"} AND ${query.due_by ?? "9999-12-31"} THEN ${this.at("$.due_on")} END
          ELSE (SELECT min(json_extract(part.value,'$.due_on')) FROM json_each(current.snapshot_json,'$.installments') part
            WHERE json_extract(part.value,'$.due_on') BETWEEN ${query.due_from ?? "0000-01-01"} AND ${query.due_by ?? "9999-12-31"}) END`
        : undefined

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`instr(lower(${this.at("$.payee.name")}), lower(${search})) > 0`,
        scope: and(
          query.counterparty_id === undefined
            ? undefined
            : sql`${this.at("$.payee.counterparty.id")} = ${query.counterparty_id}`,
          query.purchase_id === undefined
            ? undefined
            : sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.purchase_ids') held WHERE held.value = ${query.purchase_id})`,
          query.status === undefined ? undefined : sql`${this.at("$.status")} = ${query.status}`,
          matchingDue
            ? sql`coalesce(json_extract(current.snapshot_json,'$.installments[#-1].due_on'),json_extract(current.snapshot_json,'$.due_on')) >= ${query.due_from} AND ${matchingDue} IS NOT NULL`
            : query.due_from === undefined
              ? undefined
              : sql`${this.at("$.due_on")} >= ${query.due_from}`,
          query.due_by === undefined ? undefined : sql`${this.at("$.due_on")} <= ${query.due_by}`,
          query.from === undefined ? undefined : sql`${this.at("$.issued_on")} >= ${query.from}`,
          query.to === undefined ? undefined : sql`${this.at("$.issued_on")} <= ${query.to}`,
          query.min_minor === undefined
            ? undefined
            : sql`${this.at("$.amount_minor")} >= ${query.min_minor}`,
          query.max_minor === undefined
            ? undefined
            : sql`${this.at("$.amount_minor")} <= ${query.max_minor}`,
          query.requested_by === undefined
            ? undefined
            : sql`${this.at("$.requested_by")} = ${query.requested_by}`,
        ),
        order: matchingDue ?? (isByDue ? this.at("$.due_on") : undefined),
      },
      query,
    )

    const found = rows.map((row) => ({
      row,
      request: this.toEntity({
        ...omitKeys(row, [
          "record_id",
          "revision",
          "actor_account_id",
          "recorded_at",
          "request_id",
        ]),
        expected_revision: row.revision - 1,
      }),
    }))

    const reviewed = await new ReadBankAccountVersions(this.c).withReview({
      versions: readsBankAccounts
        ? found.flatMap((item) =>
            item.request.version.isActive ? (item.request.version.bank_account ?? []) : [],
          )
        : [],
      isShown: true,
    })

    const accounts = reviewed.map((item) => item.account)

    const linked =
      (readsPurchases || query.reconcile === "purchases") && !query.history
        ? found.filter(
            (item) =>
              (item.request.version.status === "draft" ||
                (query.reconcile === "purchases" && item.request.version.status === "approved")) &&
              item.request.version.purchase_ids.length > 0,
          )
        : null

    const payments = linked
      ? await new ReadPurchasePayments(this.c).execute({
          ids: linked.flatMap((item) => item.request.version.purchase_ids),
        })
      : null

    if (linked?.length) {
      // 実績を読んでいる間に取り消され、同じ発注が別の依頼に移っていれば、旧依頼に結び付けない。
      const versions = linked.map((item) => ({ id: item.row.id, revision: item.row.revision }))

      const unchanged = await checkCondition(
        this.c.env.DB,
        sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(versions)}) seen
          WHERE (SELECT max(revision) FROM ${requests} WHERE record_id = json_extract(seen.value,'$.id'))
            IS NOT json_extract(seen.value,'$.revision'))`,
      )

      if (!unchanged) {
        throw new ConflictError("payment_request_revision_conflict")
      }
    }

    const byId = payments && new Map(payments.map((purchase) => [purchase.id, purchase]))
    const reconciliation = new PaymentReconciliationService()

    return found.map((item) => ({
      ...item.row,
      approval_payload: item.request.approvalPayload(accounts),
      ...(readsBankAccounts &&
      !query.history &&
      item.request.version.isActive &&
      item.request.version.bank_account
        ? {
            bank_account_review: reviewed.some(
              (entry) =>
                entry.current &&
                entry.account.id === item.request.version.bank_account?.id &&
                entry.account.revision === item.request.version.bank_account.revision,
            )
              ? "current"
              : "review",
          }
        : {}),
      ...(byId &&
      item.request.version.status === "draft" &&
      item.request.version.purchase_ids.length > 0
        ? { schedule_review: reconciliation.plan(item.request.version, byId) }
        : {}),
      ...(byId && query.reconcile === "purchases"
        ? {
            reconciliation: reconciliation.compare(
              item.request.version,
              byId,
              this.c.var.revisions.today,
            ),
          }
        : {}),
    }))
  }

  /** 同じ冪等キーで記録した版と、最新の版と、最新の版を記録した時刻を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(requests, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
      recordedAt: loaded.current?.recorded_at ?? null,
    }
  }

  /** 指定した版を読む。無ければ null。 */
  find(id: string, revision: number) {
    return this.c.var.revisions.snapshot(requests, { id, revision }, (value) =>
      this.toEntity(rowSchema.parse(value)),
    )
  }

  /** 取り消しても取り下げてもいない別の依頼が、この版と同じ購買を指しているか。 */
  isPurchaseTaken(request: PaymentRequestChangeValue) {
    return checkCondition(this.c.env.DB, this.takenBy(request))
  }

  /**
   * 版を一つ足し、足した証憑の添付を同時に紐付ける。同じ購買を指す依頼が無いことも、同じバッチで確かめる。同時に届いた二つの
   * 依頼が両方残ると、二重に払うため。
   */
  async save(request: PaymentRequestEntity, key: string) {
    const links = await new PaymentRequestEvidenceAdapter(this.c).prepareLinks(
      request.addedEvidence,
    )

    if (links instanceof ApplicationError) {
      return links
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(request),
      key,
      references: [
        ...(request.version.isActive && request.version.bank_account
          ? [
              new IsBankAccountPayable(this.c).guard({
                ...request.version.bank_account,
                counterpartyId: request.version.payee.counterparty!.id,
              }),
            ]
          : []),
        ...(request.version.isActive && request.version.purchase_ids.length > 0
          ? [
              batchGuard(this.c.env.DB, sql`NOT ${this.takenBy(request.version)}`),
              new ArePurchasesPayable(this.c).guard({
                ids: request.version.purchase_ids,
                counterpartyId: request.version.payee.counterparty!.id,
              }),
            ]
          : []),
        ...links,
      ],
    })
  }

  /** 購買を指す依頼は、その購買の相手を指す。購買の相手は変わらないので、同じ相手の依頼だけを索引で引いて比べる。 */
  private takenBy(request: PaymentRequestChangeValue): SQL {
    return sql`EXISTS (SELECT 1 FROM ${requests} current
      WHERE ${this.at("$.payee.counterparty.id")} = ${request.payee.counterparty?.id ?? null}
        AND current.record_id != ${request.id}
        AND ${isLatestCatalogRevision(storage, current)}
        AND ${this.at("$.status")} IN ('draft', 'approved')
        AND EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.purchase_ids') held
          JOIN json_each(${JSON.stringify(request.purchase_ids)}) wanted ON wanted.value = held.value))`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(request: PaymentRequestEntity): z.infer<typeof rowSchema> {
    return {
      id: request.id,
      expected_revision: request.version.expected_revision,
      ...request.version.terms,
      status: request.version.status,
      application_number: request.version.application_number,
      reason: request.version.reason,
      requested_by: request.requestedBy,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(row.snapshot_json)))
  }

  private toEntity(row: z.infer<typeof rowSchema>) {
    return new PaymentRequestEntity({
      version: new PaymentRequestChangeValue(omitKeys(row, ["requested_by"])),
      requestedBy: row.requested_by,
      addedEvidence: [],
    })
  }
}
