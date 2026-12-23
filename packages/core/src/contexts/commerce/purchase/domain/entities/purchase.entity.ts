import { ConflictError } from "@open-base/core/lib/errors"
import { orderingInputRules } from "@open-base/core/commerce/purchase/lib/ordering-input-rules"
import { z } from "zod"
import { omitKeys } from "@open-base/core/lib/utils"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { PurchaseChangeValue } from "@open-base/core/commerce/purchase/domain/values/purchase-change.value"
import {
  type PurchaseRule,
  PurchaseConditions,
} from "@open-base/core/commerce/purchase/lib/purchase-rule"
import { PurchaseTransitionService } from "@open-base/core/commerce/purchase/domain/services/purchase-transition.service"

const derivedSchema = z.strictObject({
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
type Derived = z.infer<typeof derivedSchema>

/** 前の版。依頼の内容と、版ごとに導いた項目を持つ。 */
type PreviousPurchase = PurchaseChangeValue & Derived

/** 申請の本文の上限。承認の画面に一度に出せる大きさに抑える。 */
const MAX_TERMS_LENGTH = 10000

function paymentDeadline(next: PurchaseChangeValue, limit: string | null) {
  if (next.payment !== null || next.status === "requested" || next.status === "cancelled") {
    return null
  }
  return next.notice?.payment_due_on ?? limit
}

type Props = Readonly<{
  id: string
  expectedRevision: number
  name: string
  purpose: string
  counterpartyId: string
  counterpartyRevision: number
  counterpartyName: string
  contract: { id: string; revision: number } | null
  kind:
    | "service"
    | "goods"
    | "manufacturing"
    | "repair"
    | "transport"
    | "program"
    | "processing"
    | "information"
  currency: string
  lines: {
    description: string
    quantity: number
    unit: string | null
    unit_minor: number
    amount_minor: number
  }[]
  totalMinor: number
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
  inspections: {
    inspected_on: string
    result: "accepted" | "rejected"
    note: string | null
  }[]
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
  status: "cancelled" | "accepted" | "requested" | "ordered" | "received" | "redo"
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
  requestedBy: string
  approval: {
    application_number: number
    request_revision: number
    total_minor: number
  } | null
  rule: {
    version: string
    subcontract_act: boolean
    freelance_act: boolean
    payment_limit_days: number | null
    required_items: (
      | "delivery_due_on"
      | "delivery_place"
      | "inspection_due_on"
      | "payment_due_on"
      | "payment_method"
    )[]
  } | null
  paymentLimitOn: string | null
  paymentDeadlineOn: string | null
  noticeDigest: string | null
  checksReferences: boolean
}>

/**
 * 購買の版。依頼した版は承認に回し、承認を受けた依頼の版だけを発注にできる。
 * 発注した後の受領、検査、協議、支払の記録、変更、訂正を新しい版として足す。
 */
export class PurchaseEntity {
  readonly id
  readonly expectedRevision
  readonly name
  readonly purpose
  readonly counterpartyId
  readonly counterpartyRevision
  readonly counterpartyName
  readonly contract
  readonly kind
  readonly currency
  readonly lines
  readonly totalMinor
  readonly scale
  readonly notice
  readonly receipts
  readonly inspections
  readonly nonconformities
  readonly negotiations
  readonly payment
  readonly status
  readonly change
  readonly reason
  readonly requestedBy
  readonly approval
  readonly rule
  readonly paymentLimitOn
  readonly paymentDeadlineOn
  readonly noticeDigest
  readonly checksReferences

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.name = props.name
    this.purpose = props.purpose
    this.counterpartyId = props.counterpartyId
    this.counterpartyRevision = props.counterpartyRevision
    this.counterpartyName = props.counterpartyName
    this.contract = props.contract
    this.kind = props.kind
    this.currency = props.currency
    this.lines = props.lines
    this.totalMinor = props.totalMinor
    this.scale = props.scale
    this.notice = props.notice
    this.receipts = props.receipts
    this.inspections = props.inspections
    this.nonconformities = props.nonconformities
    this.negotiations = props.negotiations
    this.payment = props.payment
    this.status = props.status
    this.change = props.change
    this.reason = props.reason
    this.requestedBy = props.requestedBy
    this.approval = props.approval
    this.rule = props.rule
    this.paymentLimitOn = props.paymentLimitOn
    this.paymentDeadlineOn = props.paymentDeadlineOn
    this.noticeDigest = props.noticeDigest
    this.checksReferences = props.checksReferences
    Object.freeze(this)
  }

  /** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
  static commandOf(snapshot: PreviousPurchase): PurchaseChangeValue {
    return new PurchaseChangeValue(
      omitKeys(snapshot, [
        "requested_by",
        "approval",
        "rule",
        "payment_limit_on",
        "payment_deadline_on",
        "notice_digest",
      ]),
    )
  }

  /** 取引先へ示す発注の内容。ハッシュを版に固定し、示した書面やデータと照合できるようにする。 */
  static noticeDocument(purchase: PurchaseChangeValue) {
    if (purchase.notice === null) {
      return null
    }

    return JSON.stringify({
      purchase_id: purchase.id,
      name: purchase.name,
      counterparty_id: purchase.counterparty_id,
      counterparty_name: purchase.counterparty_name,
      kind: purchase.kind,
      currency: purchase.currency,
      lines: purchase.lines,
      total_minor: purchase.total_minor,
      notice: purchase.notice,
    })
  }

  /** 申請の本文にする依頼の内容。依頼中の版だけが申請に回せる。 */
  static approvalPayload(purchase: PurchaseChangeValue) {
    if (purchase.status !== "requested") {
      return null
    }

    return {
      purchase_id: purchase.id,
      purchase_revision: purchase.expected_revision + 1,
      purchase_terms: JSON.stringify({
        name: purchase.name,
        purpose: purchase.purpose,
        counterparty_id: purchase.counterparty_id,
        counterparty_revision: purchase.counterparty_revision,
        counterparty_name: purchase.counterparty_name,
        contract: purchase.contract,
        kind: purchase.kind,
        lines: purchase.lines,
      }),
      currency: purchase.currency,
      total_minor: purchase.total_minor,
    }
  }

  static change(
    previous: PreviousPurchase | null,
    input: PurchaseChangeValue,
    context: Readonly<{
      accountId: string
      approval: ApprovedSubmission | null
      noticeDigest: string | null
    }>,
  ): PurchaseEntity | ConflictError {
    const next = new PurchaseChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("purchase_revision_conflict")
    }

    if (previous?.status === "cancelled") {
      return new ConflictError("purchase_cancelled")
    }

    if (
      previous &&
      (previous.id !== next.id || previous.counterparty_id !== next.counterparty_id)
    ) {
      return new ConflictError("invalid_purchase_transition")
    }

    const allowed = previous
      ? new PurchaseTransitionService().allowsTransition(
          PurchaseEntity.commandOf(previous),
          next,
          previous.approval?.total_minor ?? null,
        )
      : next.change.type === "requested"

    if (!allowed) {
      return new ConflictError("invalid_purchase_transition")
    }

    const payload = PurchaseEntity.approvalPayload(next)

    if (payload && payload.purchase_terms.length > MAX_TERMS_LENGTH) {
      return new ConflictError("purchase_terms_too_long")
    }

    const approval = PurchaseEntity.approve(previous, next, context.approval)

    if (approval instanceof ConflictError) {
      return approval
    }

    const rule: PurchaseRule | null = PurchaseConditions.determinePurchaseRule(next)

    if (next.status !== "cancelled") {
      const failure = PurchaseConditions.checkPurchaseRule(next, rule)

      if (failure) {
        return failure
      }
    }

    if ((next.notice === null) !== (context.noticeDigest === null)) {
      return new ConflictError("invalid_purchase_transition")
    }

    const limit = PurchaseConditions.paymentLimitOn(next, rule)
    const requested = next.change.type === "requested" || next.change.type === "revised"

    const derived = derivedSchema.parse({
      requested_by: requested ? context.accountId : previous?.requested_by,
      approval,
      rule,
      payment_limit_on: limit,
      payment_deadline_on: paymentDeadline(next, limit),
      notice_digest: context.noticeDigest,
    })

    return new PurchaseEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      name: next.name,
      purpose: next.purpose,
      counterpartyId: next.counterparty_id,
      counterpartyRevision: next.counterparty_revision,
      counterpartyName: next.counterparty_name,
      contract: next.contract,
      kind: next.kind,
      currency: next.currency,
      lines: next.lines,
      totalMinor: next.total_minor,
      scale: next.scale,
      notice: next.notice,
      receipts: next.receipts,
      inspections: next.inspections,
      nonconformities: next.nonconformities,
      negotiations: next.negotiations,
      payment: next.payment,
      status: next.status,
      change: next.change,
      reason: next.reason,
      requestedBy: derived.requested_by,
      approval: derived.approval,
      rule: derived.rule,
      paymentLimitOn: derived.payment_limit_on,
      paymentDeadlineOn: derived.payment_deadline_on,
      noticeDigest: derived.notice_digest,
      checksReferences: new PurchaseTransitionService().referenceCheck(next),
    })
  }

  /** 発注の版では、直前の依頼の版を本文にした承認を確かめ、承認した総額を残す。 */
  private static approve(
    previous: PreviousPurchase | null,
    next: PurchaseChangeValue,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "ordered") {
      return previous?.approval ?? null
    }

    const payload = previous && PurchaseEntity.approvalPayload(previous)

    if (!payload || !approval?.matches(next.change.application_number, payload)) {
      return new ConflictError("purchase_approval_invalid")
    }

    return {
      application_number: next.change.application_number,
      request_revision: payload.purchase_revision,
      total_minor: payload.total_minor,
    }
  }
}
