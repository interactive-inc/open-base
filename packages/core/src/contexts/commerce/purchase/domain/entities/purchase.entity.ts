import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  NOTICE_ITEMS,
  isConsistentPurchase,
  purchaseCommandSchema,
  purchaseFieldsSchema,
  type PurchaseCommand,
} from "@open-base/core/commerce/purchase/domain/purchase-command"
import {
  checkPurchaseRule,
  determinePurchaseRule,
  paymentLimitOn,
  type PurchaseRule,
  type PurchaseRuleFailure,
} from "@open-base/core/commerce/purchase/domain/purchase-rule"
import {
  allowsTransition,
  referenceCheck,
} from "@open-base/core/commerce/purchase/domain/purchase-transition"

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
      required_items: z.array(z.enum(NOTICE_ITEMS)),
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
const DERIVED_KEYS = Object.keys(derivedSchema.shape) as (keyof Derived)[]

export const purchaseSnapshotSchema = purchaseFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isConsistentPurchase, "inconsistent purchase")
export type PurchaseSnapshot = PurchaseCommand & Derived

export type PurchaseFailure =
  | PurchaseRuleFailure
  | "purchase_revision_conflict"
  | "purchase_cancelled"
  | "purchase_approval_invalid"
  | "purchase_terms_too_long"
  | "invalid_purchase_transition"

/** 申請の本文の上限。承認の画面に一度に出せる大きさに抑える。 */
const MAX_TERMS_LENGTH = 10000

/** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
export function purchaseCommandOf(snapshot: PurchaseSnapshot): PurchaseCommand {
  const entries = Object.entries(snapshot).filter(
    ([key]) => !(DERIVED_KEYS as string[]).includes(key),
  )
  return purchaseCommandSchema.parse(Object.fromEntries(entries))
}

/** 取引先へ示す発注の内容。ハッシュを版に固定し、示した書面やデータと照合できるようにする。 */
export function purchaseNoticeDocument(purchase: PurchaseCommand) {
  if (purchase.notice === null) return null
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
export function purchaseApprovalPayload(purchase: PurchaseCommand) {
  if (purchase.status !== "requested") return null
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

function paymentDeadline(next: PurchaseCommand, limit: string | null) {
  if (next.payment !== null || next.status === "requested" || next.status === "cancelled")
    return null
  return next.notice?.payment_due_on ?? limit
}

/**
 * 購買の版。依頼した版は承認に回し、承認を受けた依頼の版だけを発注にできる。
 * 発注した後の受領、検査、協議、支払の記録、変更、訂正を新しい版として足す。
 */
export class PurchaseEntity {
  private constructor(
    readonly snapshot: Readonly<PurchaseSnapshot>,
    readonly checksReferences: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: PurchaseSnapshot | null,
    input: PurchaseCommand,
    context: Readonly<{
      accountId: string
      approval: ApprovedSubmission | null
      noticeDigest: string | null
    }>,
  ): PurchaseEntity | PurchaseFailure {
    const next = purchaseCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "purchase_revision_conflict"
    if (previous?.status === "cancelled") return "purchase_cancelled"
    if (previous && (previous.id !== next.id || previous.counterparty_id !== next.counterparty_id))
      return "invalid_purchase_transition"
    const allowed = previous
      ? allowsTransition(purchaseCommandOf(previous), next, previous.approval?.total_minor ?? null)
      : next.change.type === "requested"
    if (!allowed) return "invalid_purchase_transition"
    const payload = purchaseApprovalPayload(next)
    if (payload && payload.purchase_terms.length > MAX_TERMS_LENGTH)
      return "purchase_terms_too_long"
    const approval = PurchaseEntity.approve(previous, next, context.approval)
    if (approval === "purchase_approval_invalid") return approval
    const rule: PurchaseRule | null = determinePurchaseRule(next)
    if (next.status !== "cancelled") {
      const failure = checkPurchaseRule(next, rule)
      if (failure) return failure
    }
    if ((next.notice === null) !== (context.noticeDigest === null))
      return "invalid_purchase_transition"
    const limit = paymentLimitOn(next, rule)
    const requested = next.change.type === "requested" || next.change.type === "revised"
    const snapshot = purchaseSnapshotSchema.parse({
      ...next,
      requested_by: requested ? context.accountId : previous?.requested_by,
      approval,
      rule,
      payment_limit_on: limit,
      payment_deadline_on: paymentDeadline(next, limit),
      notice_digest: context.noticeDigest,
    })
    return new PurchaseEntity(snapshot, referenceCheck(next))
  }

  /** 発注の版では、直前の依頼の版を本文にした承認を確かめ、承認した総額を残す。 */
  private static approve(
    previous: PurchaseSnapshot | null,
    next: PurchaseCommand,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "ordered") return previous?.approval ?? null
    const payload = previous && purchaseApprovalPayload(previous)
    if (!payload || !approval?.matches(next.change.application_number, payload))
      return "purchase_approval_invalid" as const
    return {
      application_number: next.change.application_number,
      request_revision: payload.purchase_revision,
      total_minor: payload.total_minor,
    }
  }
}
