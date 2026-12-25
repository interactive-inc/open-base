import { ApplicationError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import { ApprovalProcedureValue } from "@open-base/core/commerce/order/domain/values/approval-procedure.value"
import { ApprovedQuotationValue } from "@open-base/core/commerce/order/domain/values/approved-quotation.value"
import { OrderChangeValue } from "@open-base/core/commerce/order/domain/values/order-change.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { submissionEvidence } from "@open-base/core/system/workflow/test/approved-submission.test-support"

const confirmation = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  quotation_id: crypto.randomUUID(),
  quotation_revision: 2,
  application_number: 7,
  confirmation_reference: "confirmation",
  status: "confirmed",
  reason: "confirmed",
} as const
const cancellation = {
  ...confirmation,
  expected_revision: 1,
  status: "cancelled",
  reason: "cancel",
} as const
const agreement = {
  name: "Delivery",
  opportunity_id: crypto.randomUUID(),
  customer_id: crypto.randomUUID(),
  customer_revision: 1,
  customer_name: "Customer",
  currency: "JPY",
  valid_through: "2030-01-01",
  terms: "Delivery",
  lines: [
    {
      offering_id: crypto.randomUUID(),
      offering_name: "Item",
      offering_revision: 1,
      quantity: 2,
      unit_minor: 100,
      discount_minor: 10,
    },
  ],
  total_minor: 190,
}
const payload = {
  quotation_id: confirmation.quotation_id,
  quotation_revision: 2,
  currency: "JPY",
  total_minor: 190,
  quotation_terms: JSON.stringify(agreement),
}
function approvedWith(number: number, body: unknown) {
  const approval = ApprovedSubmission.verify(submissionEvidence({ number, body }))
  if (approval instanceof ApplicationError) {
    throw approval
  }
  return new ApprovedQuotationValue({ approval, isWaivedAtListPrice: false, payload })
}
/** 明細を一部だけ変えた見積を、申請番号なしで受注する。 */
function confirmWithoutApproval(isWaivedAtListPrice: boolean, ...patches: object[]) {
  const lines = patches.map((patch) => ({
    ...agreement.lines[0]!,
    list_unit_minor: 100,
    discount_minor: 0,
    ...patch,
  }))
  const total_minor = lines.reduce(
    (sum, line) => sum + line.quantity * line.unit_minor - line.discount_minor,
    0,
  )
  return OrderEntity.confirm(
    new OrderChangeValue({ ...confirmation, application_number: null }),
    new ApprovedQuotationValue({
      approval: null,
      isWaivedAtListPrice,
      payload: {
        ...payload,
        total_minor,
        quotation_terms: JSON.stringify({ ...agreement, lines, total_minor }),
      },
    }),
  )
}
function confirmedOrder() {
  const order = OrderEntity.confirm(new OrderChangeValue(confirmation), approvedWith(7, payload))
  if (!order) {
    throw new Error("missing order")
  }
  return order
}

test("受注には見積の版と申請番号と金額が一致する承認が必要", () => {
  const change = new OrderChangeValue(confirmation)
  const approved = approvedWith(7, payload)
  expect(OrderEntity.confirm(change, approvedWith(8, payload))).toBeNull()
  expect(OrderEntity.confirm(change, approvedWith(7, { ...payload, total_minor: 191 }))).toBeNull()
  expect(
    OrderEntity.confirm(new OrderChangeValue({ ...confirmation, quotation_revision: 3 }), approved),
  ).toBeNull()
  expect(
    OrderEntity.confirm(
      new OrderChangeValue({ ...confirmation, quotation_id: crypto.randomUUID() }),
      approved,
    ),
  ).toBeNull()
  expect(OrderEntity.confirm(new OrderChangeValue(cancellation), approved)).toBeNull()
})

test("導入先が決めたときだけ、値引きも単価の引き下げも無い見積を申請番号なしで受注し、理由を残す", () => {
  expect(confirmWithoutApproval(false, {})).toBeNull()
  expect(confirmWithoutApproval(true, {}, { unit_minor: 101 })).toMatchObject({
    applicationNumber: null,
    approvalWaiver: "list_price",
  })
  // 安くした明細か、値引きの前の単価を書いていない明細が一つでもあれば、承認が要る。
  expect(confirmWithoutApproval(true, {}, { discount_minor: 1 })).toBeNull()
  expect(confirmWithoutApproval(true, {}, { unit_minor: 99 })).toBeNull()
  expect(confirmWithoutApproval(true, {}, { list_unit_minor: undefined })).toBeNull()
  // 高くした明細で、ほかの明細の値引きを埋め合わせることはできない。
  expect(confirmWithoutApproval(true, { unit_minor: 200 }, { unit_minor: 99 })).toBeNull()
  expect(confirmedOrder().approvalWaiver).toBeUndefined()
})

test("手続きの設定は見積と同じ通貨のときだけ使う", () => {
  const procedure = (configured: string) =>
    new ApprovalProcedureValue({ configured }).forCurrency("JPY")
  expect(procedure("review@1:JPY")).toBe("review@1")
  expect(procedure("review@1:USD")).toBeNull()
  expect(procedure("review@1")).toBeNull()
})

test("取消でも合意内容を保持し、発注の根拠の差し替えと二度目の取消を拒否する", () => {
  const order = confirmedOrder()
  expect(order).toMatchObject({ revision: 1, status: "confirmed", agreement })
  expect(
    order.cancel(new OrderChangeValue({ ...cancellation, confirmation_reference: "changed" })),
  ).toBeNull()
  expect(order.cancel(new OrderChangeValue(confirmation))).toBeNull()
  const cancelled = order.cancel(new OrderChangeValue(cancellation))
  expect(cancelled).toMatchObject({ revision: 2, status: "cancelled", agreement })
  expect(cancelled?.cancel(new OrderChangeValue(cancellation))).toBeNull()
})

test("同じ依頼の再送だけを、記録した版の結果とみなす", () => {
  const order = confirmedOrder()
  expect(order.isResultOf(new OrderChangeValue(confirmation))).toBe(true)
  expect(order.isResultOf(new OrderChangeValue({ ...confirmation, reason: "other" }))).toBe(false)
  expect(order.isResultOf(new OrderChangeValue({ ...confirmation, id: crypto.randomUUID() }))).toBe(
    false,
  )
  expect(order.isResultOf(new OrderChangeValue(cancellation))).toBe(false)
})
