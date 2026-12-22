import { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import { expect, test } from "vitest"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import type { ApprovalEvidence } from "@open-base/core/commerce/order/domain/services/approval.service"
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
const decision = {
  taskKey: "review",
  round: 2,
  action: "approve",
  actorAccountId: "reviewer",
  representedAccountId: "manager",
}
const evidence: ApprovalEvidence = {
  procedure: "review@1:JPY",
  current: { submittedAt: new Date(1000), submittedBy: "author", payload },
  proposal: {
    number: 7,
    status: "approved",
    lastTaskOutcome: "approved",
    createdAt: new Date(2000),
    createdByAccountId: "author",
    procedureKey: "review",
    procedureRevision: 1,
    bodyJson: JSON.stringify(payload),
    lastTaskKey: "review",
    lastTaskRound: 2,
  },
  decisions: [decision],
}
test("受注には独立した判断者による最終回の承認が必要", () => {
  expect(OrderEntity.change(null, command, null)).toBeNull()
  for (const change of [
    { round: 1 },
    { taskKey: "other" },
    { action: "reject" },
    { actorAccountId: "author" },
    { representedAccountId: "author" },
  ]) {
    expect(
      OrderEntity.change(null, command, { ...evidence, decisions: [{ ...decision, ...change }] }),
    ).toBeNull()
  }
})
test("申請者、時点、版、申請番号、金額の不一致を拒否する", () => {
  for (const change of [
    { number: 8 },
    { createdAt: new Date(0) },
    { createdByAccountId: "other" },
    { procedureRevision: 2 },
    { bodyJson: JSON.stringify({ ...payload, total_minor: 191 }) },
  ]) {
    expect(
      OrderEntity.change(null, command, {
        ...evidence,
        proposal: { ...evidence.proposal, ...change },
      }),
    ).toBeNull()
  }
  expect(OrderEntity.change(null, { ...command, quotation_revision: 3 }, evidence)).toBeNull()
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
