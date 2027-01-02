import { ApplicationError } from "@open-base/core/lib/errors"
import { SignatureDocumentAdapter } from "@open-base/core/contract/signature/infrastructure/adapters/signature-document.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql } from "drizzle-orm"
import { signatureRevisions as signatures } from "@open-base/core/database/schema/contract/signature"
import { SignatureEntity } from "@open-base/core/contract/signature/domain/entities/signature.entity"
import { SignatureChangeValue } from "@open-base/core/contract/signature/domain/values/signature-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { z } from "zod"

/** 保存した版のJSONの形。期限や取引の検索項目を持たない古い版には null を補う。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  subject: z
    .strictObject({
      type: z.enum(["opportunity", "quotation", "contract", "purchase"]),
      id: z.string(),
      revision: z.number(),
    })
    .nullable(),
  signers: z.array(
    z.strictObject({
      name: z.string(),
      contact: z.strictObject({ id: z.string(), revision: z.number() }).nullable(),
      signed_on: z.string().nullable(),
    }),
  ),
  documents: z.array(
    z.strictObject({
      role: z.enum(["original", "signed"]),
      attachment_id: z.string(),
      sha256: z.string(),
      file_name: z.string(),
      content_type: z.string(),
      byte_size: z.number(),
    }),
  ),
  external_document: z.strictObject({ service: z.string(), id: z.string() }).nullable(),
  status: z.enum(["prepared", "sent", "completed", "cancelled"]),
  sent_on: z.string().nullable(),
  expires_on: z.string().nullable().default(null),
  transaction: z
    .strictObject({
      on: z.string(),
      counterparty_name: z.string(),
      currency: z.string().nullable(),
      amount_minor: z.number().nullable(),
    })
    .nullable()
    .default(null),
  completed_on: z.string().nullable(),
  reason: z.string(),
})

const storage = { table: signatures, target: "signature" }

type SignatureQuery = CatalogQuery &
  Readonly<{
    status?: z.infer<typeof rowSchema>["status"]
    subject_id?: string
    external_document_id?: string
    /** 署名を待つ期限の、いちばん遅い日。渡すと、まだ締結も取り消しもしていない記録を、期限の順に並べる。 */
    expires_by?: string
    transaction_from?: string
    transaction_to?: string
    counterparty_name?: string
    currency?: string
    min_amount_minor?: number
    max_amount_minor?: number
    transaction_status?: "unrecorded" | "unpriced" | "priced"
  }>

export class SignatureRepository {
  constructor(private readonly c: Context) {}

  /**
   * 署名の記録の最新の版か、一つの記録のすべての版を返す。検索は、書類の題と宛先の名前を探す。項目の場所と、期限の索引が持つ
   * 状態は、束縛した値で渡すと索引が使われないので、文に直に書く。
   */
  async list(query: SignatureQuery) {
    const day = sql`json_extract(current.snapshot_json, '$.transaction.on')`
    const amount = sql`json_extract(current.snapshot_json, '$.transaction.amount_minor')`

    const rows = await this.c.var.revisions.read<z.input<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.signers') signer WHERE instr(lower(json_extract(signer.value, '$.name')), lower(${search})) > 0)`,
        scope: and(
          query.status === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`,
          query.subject_id === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.subject.id') = ${query.subject_id}`,
          query.external_document_id === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.external_document.id') = ${query.external_document_id}`,
          query.transaction_from === undefined
            ? undefined
            : sql`${day} >= ${query.transaction_from}`,
          query.transaction_to === undefined ? undefined : sql`${day} <= ${query.transaction_to}`,
          query.counterparty_name === undefined
            ? undefined
            : sql`lower(json_extract(current.snapshot_json, '$.transaction.counterparty_name')) = lower(${query.counterparty_name})`,
          query.currency === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.transaction.currency') = ${query.currency}`,
          query.min_amount_minor === undefined
            ? undefined
            : sql`${amount} >= ${query.min_amount_minor}`,
          query.max_amount_minor === undefined
            ? undefined
            : sql`${amount} <= ${query.max_amount_minor}`,
          query.transaction_status === "unrecorded" ? sql`${day} IS NULL` : undefined,
          query.transaction_status === "unpriced"
            ? sql`${day} IS NOT NULL AND ${amount} IS NULL`
            : undefined,
          query.transaction_status === "priced" ? sql`${amount} IS NOT NULL` : undefined,
          query.expires_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.status') IN ('prepared', 'sent') AND json_extract(current.snapshot_json, '$.expires_on') <= ${query.expires_by}`,
        ),
        order:
          query.expires_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.expires_on')`,
      },
      query,
    )

    return rows.map((row) => ({
      ...row,
      expires_on: row.expires_on ?? null,
      transaction: row.transaction ?? null,
    }))
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(signatures, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 別の記録が、同じ外の書類を持つか。取り消した記録も数える。 */
  async isExternalDocumentTaken(signature: SignatureChangeValue) {
    return (
      signature.external_document !== null &&
      (await checkCondition(
        this.c.env.DB,
        sql`EXISTS (SELECT 1 FROM ${signatures} WHERE record_id != ${signature.id}
          AND json_extract(snapshot_json, '$.external_document.id') = ${signature.external_document.id})`,
      ))
    )
  }

  /** 署名の記録の版を足し、足した書類の添付を同時に紐付ける。 */
  async save(signature: SignatureEntity, key: string) {
    const links = await new SignatureDocumentAdapter(this.c).prepareLinks(signature.addedDocuments)

    if (links instanceof ApplicationError) {
      return links
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(signature),
      key,
      references: links,
    })
  }

  private toRow(signature: SignatureEntity): z.infer<typeof rowSchema> {
    return {
      id: signature.id,
      expected_revision: signature.version.expected_revision,
      name: signature.version.name,
      subject: signature.version.subject,
      signers: signature.version.signers,
      documents: signature.version.documents,
      external_document: signature.version.external_document,
      status: signature.version.status,
      sent_on: signature.version.sent_on,
      expires_on: signature.version.expires_on ?? null,
      transaction: signature.version.transaction ?? null,
      completed_on: signature.version.completed_on,
      reason: signature.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new SignatureEntity({
      version: new SignatureChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
      addedDocuments: [],
    })
  }
}
