import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { PurchaseRepository } from "@open-base/core/commerce/purchase/infrastructure/repositories/purchase.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsContractActive } from "@open-base/core/commerce/contract/interface/queries/is-contract-active"
import type { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import type { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { PurchaseEntity } from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"

type Deps = Readonly<{
  purchaseRepository: PurchaseRepository
  approval: VerifyApprovedSubmission
  isPartyActive: IsPartyActive
  isCustomerVersionCurrent: IsCustomerVersionCurrent
  isContractActive: IsContractActive
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  purpose: string
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  contract: { id: string; revision: number } | null
  kind:
    | "goods"
    | "manufacturing"
    | "repair"
    | "transport"
    | "program"
    | "processing"
    | "information"
    | "service"
  currency: string
  lines: {
    description: string
    quantity: number
    unit: string | null
    unit_minor: number
    amount_minor: number
  }[]
  total_minor: number
  scale: {
    self_capital_yen: number | null
    self_employees: number | null
    supplier_capital_yen: number | null
    supplier_employees: number | null
    supplier_declared_on: string | null
    supplier_declaration: string | null
  }
  notice: {
    ordered_on: string
    buyer_name: string
    delivery_due_on: string | null
    delivery_place: string | null
    inspects: boolean
    inspection_due_on: string | null
    payment_due_on: string | null
    payment_method:
      | "bank_transfer"
      | "account_transfer"
      | "cash"
      | "electronic_record_claim"
      | "factoring"
      | "other"
      | null
    payment_note: string | null
    pending: {
      item:
        | "delivery_due_on"
        | "delivery_place"
        | "inspection_due_on"
        | "payment_due_on"
        | "payment_method"
      reason: string
      scheduled_on: string
    }[]
    delivery: "electronic" | "paper"
    notified_on: string
  } | null
  receipts: { received_on: string; note: string | null }[]
  inspections: { inspected_on: string; result: "accepted" | "rejected"; note: string | null }[]
  nonconformities: { notified_on: string; description: string }[]
  negotiations: {
    requested_on: string
    request: string
    responded_on: string | null
    response: string | null
    outcome: "accepted" | "partially_accepted" | "declined" | null
  }[]
  payment: {
    paid_on: string
    amount_minor: number
    method:
      | "bank_transfer"
      | "account_transfer"
      | "cash"
      | "electronic_record_claim"
      | "factoring"
      | "other"
    note: string | null
  } | null
  status: "accepted" | "requested" | "ordered" | "received" | "redo" | "cancelled"
  change:
    | { type: "requested" }
    | { type: "revised" }
    | { type: "ordered"; application_number: number }
    | { type: "amended"; agreed_on: string }
    | { type: "received" }
    | { type: "inspected" }
    | { type: "nonconformity_notified" }
    | { type: "negotiation_requested" }
    | { type: "negotiation_responded" }
    | { type: "paid" }
    | { type: "corrected" }
    | { type: "cancelled" }
  reason: string
  key: string
  accountId: string
  at: Date
  procedure: string | undefined
}>

/**
 * 購買の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 発注の版は、直前の依頼の版に結び付いた承認を確かめる。取引先と契約は、依頼と発注の版で確かめる。
 */
export class RecordPurchase {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, ["key", "accountId", "at", "procedure"])
    const loaded = await this.deps.purchaseRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(PurchaseEntity.commandOf(replay.snapshot), change)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("purchase_revision_conflict")
    }

    let authorization = null

    if (props.change.type === "ordered" && latest && recordedAt) {
      authorization = await this.deps.approval.execute({
        number: props.change.application_number,
        author: latest.requested_by,
        submittedAt: recordedAt,
        accountId: props.accountId,
        procedure: props.procedure,
        at: props.at,
      })

      if (authorization instanceof UnavailableError) {
        return new UnavailableError("purchase_approval_unavailable", undefined, {
          cause: authorization,
        })
      }

      if (authorization instanceof ApplicationError) {
        return new ConflictError("purchase_approval_invalid", undefined, { cause: authorization })
      }
    }

    const document = PurchaseEntity.noticeDocument(props)

    const purchase = PurchaseEntity.change(latest, change, {
      accountId: props.accountId,
      approval: authorization?.approval ?? null,
      noticeDigest: document === null ? null : await toSha256Hex(document),
    })

    if (purchase instanceof ApplicationError) {
      return purchase
    }

    if (!purchase.checksReferences) {
      return this.deps.purchaseRepository.save(purchase, props.key)
    }

    const today = props.at.toISOString().slice(0, 10)

    const isSupplierActive = await this.deps.isPartyActive.execute({
      id: purchase.counterpartyId,
      role: "supplier",
      date: today,
    })

    if (!isSupplierActive) {
      return new ConflictError("purchase_supplier_inactive")
    }

    const isSupplierCurrent = await this.deps.isCustomerVersionCurrent.execute({
      id: purchase.counterpartyId,
      revision: purchase.counterpartyRevision,
      name: purchase.counterpartyName,
    })

    if (!isSupplierCurrent) {
      return new ConflictError("purchase_supplier_outdated")
    }

    if (
      purchase.contract &&
      !(await this.deps.isContractActive.execute({
        contract: purchase.contract,
        counterpartyId: purchase.counterpartyId,
        date: today,
      }))
    ) {
      return new ConflictError("purchase_contract_unavailable")
    }

    return this.deps.purchaseRepository.save(purchase, props.key)
  }
}
