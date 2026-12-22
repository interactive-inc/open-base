import { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import { expect, test } from "vitest"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import {
  type ApprovedQuotation,
  ApprovalService,
} from "@open-base/core/commerce/order/domain/services/approval.service"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { submissionEvidence } from "@open-base/core/system/workflow/test/approved-submission.test-support"
import { type OrderCommand } from "@open-base/core/commerce/order/domain/values/order-change.value"

const command: OrderCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  quotation_id: crypto.randomUUID(),
  quotation_revision: 2,
  application_number: 7,
  confirmation_reference: "confirmation",
  status: "confirmed",
  reason: "confirmed",
}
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
  quotation_id: command.quotation_id,
  quotation_revision: 2,
  currency: "JPY",
  total_minor: 190,
  quotation_terms: JSON.stringify(agreement),
}
function approvedWith(number: number, body: unknown): ApprovedQuotation {
  const approval = ApprovedSubmission.verify(submissionEvidence({ number, body }))
  if (!approval) throw new Error("approval rejected")
  return { approval, payload }
}
const evidence = approvedWith(7, payload)
test("受注には見積の版と申請番号と金額が一致する承認が必要", () => {
  expect(OrderEntity.change(null, command, null)).toBeNull()
  expect(OrderEntity.change(null, command, approvedWith(8, payload))).toBeNull()
  expect(
    OrderEntity.change(null, command, approvedWith(7, { ...payload, total_minor: 191 })),
  ).toBeNull()
  expect(OrderEntity.change(null, { ...command, quotation_revision: 3 }, evidence)).toBeNull()
  expect(
    OrderEntity.change(null, { ...command, quotation_id: crypto.randomUUID() }, evidence),
  ).toBeNull()
})
test("手続きの設定は見積と同じ通貨のときだけ使う", () => {
  const service = new ApprovalService()
  expect(service.procedureFor("review@1:JPY", "JPY")).toBe("review@1")
  expect(service.procedureFor("review@1:USD", "JPY")).toBeNull()
  expect(service.procedureFor("review@1", "JPY")).toBeNull()
})
test("取消でも合意内容を保持し、同じ受注を再確定できない", () => {
  const order = OrderEntity.change(null, command, evidence)
  expect(order?.agreement).toEqual(agreement)
  if (!order) throw new Error("missing order")
  const cancel = {
    ...command,
    expected_revision: 1,
    status: "cancelled",
    reason: "cancel",
  } as const
  expect(
    OrderEntity.change(
      OrderRepository.revisionOf(order),
      { ...cancel, confirmation_reference: "changed" },
      null,
    ),
  ).toBeNull()
  const cancelled = OrderEntity.change(OrderRepository.revisionOf(order), cancel, null)
  expect(cancelled?.agreement).toEqual(agreement)
  if (!cancelled) throw new Error("missing cancellation")
  expect(OrderEntity.change(OrderRepository.revisionOf(cancelled), command, evidence)).toBeNull()
})
