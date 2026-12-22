import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoiceOrderAgreement } from "@open-base/core/accounting/invoice/domain/services/check-invoice-order.service"

/** 下書きと訂正の版の発行者と税額、計算に使った登録情報の版を同じバッチで確かめる文。 */
export type InvoiceDrafting<Effect extends object> =
  | Readonly<{ issuer: unknown; tax: unknown; guards: readonly Effect[] }>
  | ConflictError

export type InvoiceReferences<Effect extends object> = Readonly<{
  accountId: string
  /** 申請番号の承認を、申請した人と、承認する版の前の版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: Effect }>
  /** 業務context同士は依存しないため、合成側が消費税の公開操作で発行者と税額を求める。 */
  draft: (
    invoice: Omit<Props, "key"> & { contact: { id: string; revision: number } | null },
  ) => Promise<InvoiceDrafting<Effect>>
  /** 受注で合意した条件と、受注が取り消されていないことを同じバッチで確かめる文。無ければnull。 */
  order: (orderId: string) => Promise<{ agreement: InvoiceOrderAgreement; guard: Effect } | null>
  /** 取引先、契約、発行者の登録情報を、版の追記と同じバッチで確かめる文。 */
  references: (invoice: InvoiceEntity) => Promise<readonly Effect[]>
  /** 交付の版と同じバッチに並べる、他のcontextへの引き渡し（仕訳の下書きなど）の文。 */
  effects: (invoice: InvoiceEntity, key: string) => Promise<readonly Effect[] | ApplicationError>
}>

type Deps = Readonly<{
  invoiceRepository: InvoiceRepository
}> &
  InvoiceReferences<WriteEffect>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "invoice" | "return"
  original: { invoice_id: string } | null
  basis:
    | { type: "order"; order_id: string }
    | {
        type: "contract"
        contract_id: string
        contract_revision: number
        period: { starts_on: string; ends_on: string }
      }
    | null
  counterparty: { id: string; revision: number; name: string }
  issued_on: string
  due_on: string | null
  price_basis: "inclusive" | "exclusive"
  lines: {
    description: string
    quantity: number
    unit_minor: number
    discount_minor: number
    amount_minor: number
    tax: {
      category: string
      taxed_on: string
      date_basis: string
      transitional: Record<string, string> | null
    }
    order_line: number | null
  }[]
  note: string | null
  status: "draft" | "voided" | "issued" | "discarded"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "issued"; application_number: number }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
  contact?: { id: string; revision: number } | null | undefined
  key: string
}>

/** 請求書の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordInvoice {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const plan = await this.planInvoice(omitKeys(props, ["key"]), props.key)

    if (plan instanceof ApplicationError) {
      return plan
    }

    if ("replay" in plan) {
      return plan.replay
    }

    return this.deps.invoiceRepository.save(plan.invoice, props.key, plan.references, plan.effects)
  }
  /**
   * 請求書の版を一つ足す前の確認。再送なら保存済みの版を、そうでなければ検証した版と、同じバッチで
   * 照合する文と、同じバッチで引き渡す文を返す。
   */
  private async planInvoice(input: Omit<Props, "key">, key: string) {
    const command = { ...input, contact: input.contact ?? null }
    const loaded = await this.deps.invoiceRepository.load(command.id, key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(InvoiceEntity.commandOf(replay.snapshot), command)
        ? { replay: { id: command.id, revision: replay.revision } }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision) {
      return new ConflictError("invoice_revision_conflict")
    }

    const change = command.change
    const drafting = change.type === "drafted" || change.type === "revised"
    const drafted = drafting ? await this.deps.draft(command) : null

    if (drafted instanceof ApplicationError) {
      return drafted
    }

    const approving = change.type === "issued" || change.type === "voided"
    const author = change.type === "issued" ? latest?.prepared_by : this.deps.accountId

    const authorization =
      approving && latest && recordedAt && author
        ? await this.deps.authorize(change.application_number, author, recordedAt)
        : null

    const checking = drafting || change.type === "issued"

    const original =
      command.original && checking
        ? await this.deps.invoiceRepository.findOriginal(command.original.invoice_id, command.id)
        : null

    const order =
      command.basis?.type === "order" && checking
        ? await this.deps.order(command.basis.order_id)
        : null

    const invoice = InvoiceEntity.change(latest, command, {
      accountId: this.deps.accountId,
      approval: authorization?.approval ?? null,
      drafting: drafted ? { issuer: drafted.issuer, tax: drafted.tax } : null,
      original,
      order: order?.agreement ?? null,
    })

    if (invoice instanceof ApplicationError) {
      return invoice
    }

    const effects = await this.deps.effects(invoice, key)

    if (effects instanceof ApplicationError) {
      return effects
    }

    const references = [
      ...(authorization ? [authorization.guard] : []),
      ...(drafted?.guards ?? []),
      ...(order ? [order.guard] : []),
      ...(await this.deps.references(invoice)),
    ]

    return { invoice, references, effects }
  }
}
