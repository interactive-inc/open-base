import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { PurchaseRepository } from "@open-base/core/procurement/purchase/infrastructure/repositories/purchase.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"
import { PurchaseJournalService } from "@open-base/core/procurement/purchase/domain/services/purchase-journal.service"
import { PurchaseEntity } from "@open-base/core/procurement/purchase/domain/entities/purchase.entity"

type Deps = Readonly<{
  purchaseRepository: PurchaseRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  purpose: string
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  /** 発注書の宛先の、社外の人物。 */
  recipient_person_id?: string | undefined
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
    /** 費用を負担する案件と部門。社内の区分なので、取引先へ示す発注の内容には入れない。 */
    project_id?: string | undefined
    organization_id?: string | undefined
    /** 入庫する在庫の品目。数量と単位は品目の最小の単位で書く。 */
    item_id?: string | undefined
    /** 仕訳の下書きに使う消費税の区分。付けるときは金額を税込で書く。 */
    tax_category?: string | undefined
  }[]
  total_minor: number
  scale: {
    self_capital_yen: number | null
    freelance?: {
      self: {
        form: "individual" | "corporation"
        officers: number
        uses_employees: boolean
        evidence_revision: string
      }
      supplier: {
        form: "individual" | "corporation"
        officers: number
        uses_employees: boolean
        evidence_revision: string
      }
    }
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
  receipts: { received_on: string; note: string | null; quantities?: number[] | undefined }[]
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
    parts?:
      | {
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
        }[]
      | undefined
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
    /** `application_number` は依頼の承認の申請番号。承認を省いて発注するなら null。 */
    | { type: "ordered"; application_number: number | null }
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
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 承認を省くと導入先が決めていて、総額が、指す仕入先との契約で決めた額の中か。 */
  isApprovalWaivedUnderContract: boolean
  /** 取引先が利用中で、仕入先の役割が今日有効か。依頼と発注の版で使う。 */
  isSupplierActive: boolean
  /** 取引先の名前と版が最新か。依頼と発注の版で使う。 */
  isSupplierCurrent: boolean
  /** 契約の版が取引先とのもので、今日有効か。契約を指す依頼と発注の版で使う。 */
  isContractActive: boolean
  /** 宛先の人物が記録されているか。宛先が無ければ使わない。 */
  isRecipientKnown: boolean
  /** 新しく指した案件が、全て記録されていて見られるか。 */
  areProjectsKnown: boolean
  /** 新しく指した部門が、どれも今日有効か。 */
  areOrganizationsActive: boolean
  /** 新しく指した在庫の品目を使えない理由。取扱中でないか、明細の単位が品目と違う。使えれば null。 */
  itemFault: "unavailable" | "unit_mismatch" | null
  /** 明細の消費税の区分が、消費税の規則にあるものか。区分を付けた依頼、変更、訂正の版で使う。 */
  areTaxCategoriesKnown: boolean
  /** 検収と支払の版で作る仕訳の下書きの識別子と勘定科目。設定していなければ null。 */
  journal: {
    entryId: string
    accounts: {
      expense: string
      inventory: string
      payable: string
      cash: string
      tax?: string | undefined
    }
  } | null
}>

/**
 * 購買の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 申請番号のある発注の版は、直前の依頼の版に結び付いた承認を確かめる。取引先と契約は、依頼と発注の版で確かめる。
 */
export class RecordPurchase {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new PurchaseChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      purpose: props.purpose,
      counterparty_id: props.counterparty_id,
      counterparty_revision: props.counterparty_revision,
      counterparty_name: props.counterparty_name,
      recipient_person_id: props.recipient_person_id,
      contract: props.contract,
      kind: props.kind,
      currency: props.currency,
      lines: props.lines,
      total_minor: props.total_minor,
      scale: props.scale,
      notice: props.notice,
      receipts: props.receipts,
      inspections: props.inspections,
      nonconformities: props.nonconformities,
      negotiations: props.negotiations,
      payment: props.payment,
      status: props.status,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.purchaseRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("purchase_revision_conflict")
    }

    let approval = null

    if (
      props.change.type === "ordered" &&
      props.change.application_number !== null &&
      loaded.latest &&
      loaded.recordedAt
    ) {
      approval = ApprovedSubmission.verify({
        submission: props.submission,
        author: loaded.latest.requestedBy,
        submittedAt: loaded.recordedAt,
        procedure: props.procedure,
      })

      if (approval instanceof UnavailableError) {
        return new UnavailableError("purchase_approval_unavailable", undefined, {
          cause: approval,
        })
      }

      if (approval instanceof ApplicationError) {
        return new ConflictError("purchase_approval_invalid", undefined, { cause: approval })
      }
    }

    const entry = {
      accountId: props.accountId,
      approval,
      isApprovalWaivedUnderContract: props.isApprovalWaivedUnderContract,
      noticeDigest:
        command.noticeDocument === null ? null : await toSha256Hex(command.noticeDocument),
    }

    const purchase = loaded.latest
      ? loaded.latest.change(command, entry)
      : PurchaseEntity.open(command, entry)

    if (purchase instanceof ApplicationError) {
      return purchase
    }

    if (props.recipient_person_id !== undefined && !props.isRecipientKnown) {
      return new ConflictError("purchase_recipient_unavailable")
    }

    const added = command.referencesAddedTo(loaded.latest?.version ?? null)

    if (added.projects.length > 0 && !props.areProjectsKnown) {
      return new ConflictError("purchase_project_unavailable")
    }

    if (added.organizations.length > 0 && !props.areOrganizationsActive) {
      return new ConflictError("purchase_organization_unavailable")
    }

    if (added.items.length > 0 && props.itemFault !== null) {
      return new ConflictError(
        props.itemFault === "unit_mismatch"
          ? "purchase_item_unit_mismatch"
          : "purchase_item_unavailable",
      )
    }

    if (!props.areTaxCategoriesKnown) {
      return new ConflictError("purchase_tax_category_invalid")
    }

    if (purchase.needsContractLimit && !props.isApprovalWaivedUnderContract) {
      return new ConflictError("purchase_approval_required")
    }

    if (!purchase.checksReferences) {
      const journal = props.journal
        ? new PurchaseJournalService().draft(
            purchase,
            props.journal.accounts,
            props.journal.entryId,
          )
        : null

      const account = props.journal?.accounts.tax

      return this.deps.purchaseRepository.save(
        purchase,
        props.key,
        journal,
        account === undefined ? null : { account, deductions: null },
      )
    }

    if (!props.isSupplierActive) {
      return new ConflictError("purchase_supplier_inactive")
    }

    if (!props.isSupplierCurrent) {
      return new ConflictError("purchase_supplier_outdated")
    }

    if (props.contract && !props.isContractActive) {
      return new ConflictError("purchase_contract_unavailable")
    }

    return this.deps.purchaseRepository.save(purchase, props.key, null)
  }
}
