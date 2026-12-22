import { PurchaseRepository } from "@open-base/core/commerce/purchase/infrastructure/repositories/purchase.repository"
import { expect, test } from "vitest"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  PurchaseEntity,
  purchaseApprovalPayload,
  purchaseCommandOf,
  type PurchaseSnapshot,
} from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import {
  type PurchaseCommand,
  PurchaseChangeValue,
} from "@open-base/core/commerce/purchase/domain/values/purchase-change.value"
import {
  approvalFor,
  approver,
  notice,
  ordered,
  requested,
  requester,
} from "@open-base/core/commerce/purchase/test/purchase-command.test-support"

const digest = "d".repeat(64)

function change(
  previous: PurchaseSnapshot | null,
  command: PurchaseCommand,
  approval: ApprovedSubmission | null = null,
  accountId = requester,
) {
  return PurchaseEntity.change(previous, command, {
    accountId,
    approval,
    noticeDigest: command.notice ? digest : null,
  })
}

function apply(
  previous: PurchaseSnapshot | null,
  command: PurchaseCommand,
  approval: ApprovedSubmission | null = null,
) {
  const result = change(previous, command, approval, previous ? approver : requester)
  if (typeof result === "string") throw new Error(result)
  return PurchaseRepository.revisionOf(result)
}

function next(previous: PurchaseSnapshot, patch: Partial<PurchaseCommand>): PurchaseCommand {
  return {
    ...purchaseCommandOf(previous),
    expected_revision: previous.expected_revision + 1,
    reason: "Record",
    ...patch,
  }
}

function orderedSnapshot() {
  const request = apply(null, requested)
  const payload = purchaseApprovalPayload(request)!
  return apply(request, ordered(), approvalFor(payload))
}

test("依頼は最初の版だけで、依頼した人を残して取引先と契約の照合を求める", () => {
  const entity = change(null, requested)
  if (typeof entity === "string") throw new Error(entity)
  expect(PurchaseRepository.revisionOf(entity)).toMatchObject({
    requested_by: requester,
    approval: null,
    rule: null,
  })
  expect(entity.checksReferences).toBe(true)
  expect(change(null, { ...requested, expected_revision: 1 })).toBe("purchase_revision_conflict")
  expect(change(null, { ...ordered(), expected_revision: 0 })).toBe("invalid_purchase_transition")
  const request = apply(null, requested)
  expect(change(request, next(request, { change: { type: "revised" } }))).toBe(
    "invalid_purchase_transition",
  )
  expect(
    change(
      request,
      next(request, { change: { type: "revised" }, counterparty_id: crypto.randomUUID() }),
    ),
  ).toBe("invalid_purchase_transition")
  const revised = apply(request, next(request, { change: { type: "revised" }, name: "Rebuild" }))
  expect(revised.requested_by).toBe(approver)
})

test("発注には直前の依頼の版を本文にした承認が要り、承認した総額を残す", () => {
  const request = apply(null, requested)
  const payload = purchaseApprovalPayload(request)!
  expect(payload).toMatchObject({ purchase_id: requested.id, purchase_revision: 1 })
  expect(change(request, ordered())).toBe("purchase_approval_invalid")
  expect(change(request, ordered(8), approvalFor(payload))).toBe("purchase_approval_invalid")
  expect(change(request, ordered(), approvalFor({ ...payload, total_minor: 1 }))).toBe(
    "purchase_approval_invalid",
  )
  expect(change(request, ordered(), approvalFor({ ...payload, purchase_revision: 2 }))).toBe(
    "purchase_approval_invalid",
  )
  expect(() => approvalFor(payload, { decider: requester })).toThrow("approval rejected")
  expect(
    change(request, { ...ordered(), lines: requested.lines.slice(0, 1), total_minor: 500000 }),
  ).toBe("invalid_purchase_transition")
  const order = apply(request, ordered(), approvalFor(payload))
  expect(order).toMatchObject({
    status: "ordered",
    requested_by: requester,
    approval: { application_number: 7, request_revision: 1, total_minor: 520000 },
    rule: { version: "2026-01-01", subcontract_act: true, payment_limit_days: 60 },
    notice_digest: digest,
    payment_deadline_on: "2026-07-31",
  })
  expect(purchaseApprovalPayload(order)).toBeNull()
})

test("明示事項は値か未定の理由と予定の日が要り、手形は選べない", () => {
  const request = apply(null, requested)
  const approval = approvalFor(purchaseApprovalPayload(request)!)
  const missing = { ...ordered(), notice: { ...notice, delivery_place: null } }
  expect(change(request, missing, approval)).toBe("purchase_notice_incomplete")
  const pending = {
    ...ordered(),
    notice: {
      ...notice,
      delivery_place: null,
      pending: [
        { item: "delivery_place" as const, reason: "Site not fixed", scheduled_on: "2026-06-10" },
      ],
    },
  }
  expect(typeof change(request, pending, approval)).toBe("object")
  expect(
    PurchaseChangeValue.schema.safeParse({
      ...ordered(),
      notice: { ...notice, payment_method: "promissory_note" },
    }).success,
  ).toBe(false)
  expect(
    PurchaseChangeValue.schema.safeParse({
      ...pending,
      notice: { ...pending.notice, delivery_place: "Office" },
    }).success,
  ).toBe(false)
  expect(change(request, { ...ordered(), notice: { ...notice, ordered_on: "2025-12-31" } })).toBe(
    "purchase_approval_invalid",
  )
  expect(
    change(
      request,
      {
        ...ordered(),
        notice: {
          ...notice,
          ordered_on: "2025-12-31",
          notified_on: "2025-12-31",
        },
      },
      approval,
    ),
  ).toBe("purchase_rule_unavailable")
})

test("支払期日は受領した日を1日目として60日以内で、受領では期日を早めることだけができる", () => {
  const request = apply(null, requested)
  const approval = approvalFor(purchaseApprovalPayload(request)!)
  const late = { ...ordered(), notice: { ...notice, payment_due_on: "2026-08-29" } }
  expect(change(request, late, approval)).toBe("purchase_payment_due_exceeds_limit")
  const due = { ...notice, payment_due_on: "2026-08-20" }
  const order = apply(request, { ...ordered(), notice: due }, approval)
  const receive = (payment_due_on: string) =>
    next(order, {
      change: { type: "received" },
      status: "received",
      receipts: [{ received_on: "2026-06-10", note: null }],
      notice: { ...due, payment_due_on },
    })
  expect(change(order, receive("2026-08-20"))).toBe("purchase_payment_due_exceeds_limit")
  expect(change(order, receive("2026-08-09"))).toBe("purchase_payment_due_exceeds_limit")
  expect(change(order, receive("2026-08-21"))).toBe("invalid_purchase_transition")
  expect(apply(order, receive("2026-08-08"))).toMatchObject({
    payment_limit_on: "2026-08-08",
    payment_deadline_on: "2026-08-08",
  })
})

test("委託でない物品の購入には支払期日の上限と明示事項の必須を当てず、判定できない規模は対象として扱う", () => {
  const goods = { ...requested, kind: "goods" as const }
  const request = apply(null, goods)
  const approval = approvalFor(purchaseApprovalPayload(request)!)
  const bare = {
    ...notice,
    delivery_place: null,
    payment_method: null,
    payment_due_on: "2026-12-31",
  }
  expect(apply(request, { ...ordered(), kind: "goods", notice: bare }, approval).rule).toEqual({
    version: "2026-01-01",
    subcontract_act: false,
    freelance_act: false,
    payment_limit_days: null,
    required_items: [],
  })
  const unknown = {
    ...requested,
    id: crypto.randomUUID(),
    scale: {
      self_capital_yen: null,
      self_employees: null,
      supplier_capital_yen: null,
      supplier_employees: null,
      supplier_declared_on: null,
      supplier_declaration: null,
    },
  }
  const unknownRequest = apply(null, unknown)
  const unknownApproval = approvalFor(purchaseApprovalPayload(unknownRequest)!)
  const unknownOrder = { ...ordered(), id: unknown.id, scale: unknown.scale }
  expect(change(unknownRequest, { ...unknownOrder, notice: bare }, unknownApproval)).toBe(
    "purchase_notice_incomplete",
  )
  expect(apply(unknownRequest, unknownOrder, unknownApproval).rule).toMatchObject({
    subcontract_act: true,
    freelance_act: true,
    payment_limit_days: 60,
  })
})

test("検査で不合格ならやり直しになり、上限は最初の受領日から数える", () => {
  const order = orderedSnapshot()
  const first = { received_on: "2026-06-10", note: null }
  const received = apply(
    order,
    next(order, { change: { type: "received" }, status: "received", receipts: [first] }),
  )
  const rejected = { inspected_on: "2026-06-12", result: "rejected" as const, note: "Broken" }
  expect(
    PurchaseChangeValue.schema.safeParse(
      next(received, {
        change: { type: "inspected" },
        status: "redo",
        inspections: [{ ...rejected, note: null }],
      }),
    ).success,
  ).toBe(false)
  const redo = apply(
    received,
    next(received, { change: { type: "inspected" }, status: "redo", inspections: [rejected] }),
  )
  const again = apply(
    redo,
    next(redo, {
      change: { type: "received" },
      status: "received",
      receipts: [first, { received_on: "2026-06-20", note: "Fixed" }],
    }),
  )
  expect(again.payment_limit_on).toBe("2026-08-08")
  const accepted = apply(
    again,
    next(again, {
      change: { type: "inspected" },
      status: "accepted",
      inspections: [rejected, { inspected_on: "2026-06-21", result: "accepted", note: null }],
    }),
  )
  expect(
    change(
      accepted,
      next(accepted, {
        change: { type: "nonconformity_notified" },
        nonconformities: [{ notified_on: "2026-06-01", description: "Defect" }],
      }),
    ),
  ).toBe("invalid_purchase_transition")
  const notified = apply(
    accepted,
    next(accepted, {
      change: { type: "nonconformity_notified" },
      nonconformities: [{ notified_on: "2026-09-01", description: "Defect found later" }],
    }),
  )
  expect(notified.nonconformities).toHaveLength(1)
  expect(
    change(
      accepted,
      next(accepted, {
        change: { type: "cancelled" },
        status: "cancelled",
        receipts: [],
        inspections: [],
      }),
    ),
  ).toBe("invalid_purchase_transition")
})

test("価格の協議は申し出と応答を順に記録し、支払いの事実を一度だけ記録する", () => {
  const order = orderedSnapshot()
  const request = { requested_on: "2026-06-05", request: "Material costs rose" }
  const open = { ...request, responded_on: null, response: null, outcome: null }
  const asked = apply(
    order,
    next(order, { change: { type: "negotiation_requested" }, negotiations: [open] }),
  )
  expect(
    PurchaseChangeValue.schema.safeParse(
      next(asked, { change: { type: "negotiation_requested" }, negotiations: [open, open] }),
    ).success,
  ).toBe(false)
  const answer = {
    ...request,
    responded_on: "2026-06-08",
    response: "Raise the unit price",
    outcome: "accepted" as const,
  }
  const answered = apply(
    asked,
    next(asked, { change: { type: "negotiation_responded" }, negotiations: [answer] }),
  )
  expect(
    change(
      answered,
      next(answered, {
        change: { type: "negotiation_responded" },
        negotiations: [{ ...answer, response: "Other" }],
      }),
    ),
  ).toBe("invalid_purchase_transition")
  const payment = {
    paid_on: "2026-07-31",
    amount_minor: 520000,
    method: "bank_transfer" as const,
    note: null,
  }
  const paid = apply(answered, next(answered, { change: { type: "paid" }, payment }))
  expect(paid.payment_deadline_on).toBeNull()
  expect(change(paid, next(paid, { change: { type: "paid" } }))).toBe("invalid_purchase_transition")
  expect(
    change(
      paid,
      next(paid, { change: { type: "amended", agreed_on: "2026-08-01" }, name: "Changed" }),
    ),
  ).toBe("invalid_purchase_transition")
})

test("変更は承認した総額を超えられず、訂正は記録の形を変えず、取消は受領の前だけ", () => {
  const order = orderedSnapshot()
  const raise = {
    lines: [
      { description: "Build", quantity: 1, unit: null, unit_minor: 530000, amount_minor: 530000 },
    ],
    total_minor: 530000,
  }
  expect(
    change(order, next(order, { change: { type: "amended", agreed_on: "2026-06-02" }, ...raise })),
  ).toBe("invalid_purchase_transition")
  const cut = {
    lines: [
      { description: "Build", quantity: 1, unit: null, unit_minor: 480000, amount_minor: 480000 },
    ],
    total_minor: 480000,
  }
  expect(
    change(order, next(order, { change: { type: "amended", agreed_on: "2026-05-01" }, ...cut })),
  ).toBe("invalid_purchase_transition")
  const amended = apply(
    order,
    next(order, { change: { type: "amended", agreed_on: "2026-06-02" }, ...cut }),
  )
  expect(amended).toMatchObject({ total_minor: 480000, approval: { total_minor: 520000 } })
  expect(
    change(
      amended,
      next(amended, {
        change: { type: "corrected" },
        lines: [{ ...cut.lines[0]!, description: "Other" }],
      }),
    ),
  ).toBe("invalid_purchase_transition")
  expect(change(amended, next(amended, { change: { type: "corrected" } }))).toBe(
    "invalid_purchase_transition",
  )
  const corrected = apply(
    amended,
    next(amended, {
      change: { type: "corrected" },
      scale: { ...requested.scale, supplier_employees: 0 },
    }),
  )
  expect(corrected.rule).toMatchObject({ freelance_act: true })
  const cancelled = apply(
    corrected,
    next(corrected, { change: { type: "cancelled" }, status: "cancelled" }),
  )
  expect(cancelled.payment_deadline_on).toBeNull()
  expect(change(cancelled, next(cancelled, { name: "Again" }))).toBe("purchase_cancelled")
})
