import { omitKeys } from "@open-base/core/lib/utils"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import type { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import { PurchaseEntity } from "@open-base/core/procurement/purchase/domain/entities/purchase.entity"
import { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"
import {
  approvalFor,
  approver,
  notice,
  ordered,
  requested,
  requester,
} from "@open-base/core/procurement/purchase/test/purchase-command.test-support"
import { ZodError } from "zod"

type Fields = ConstructorParameters<typeof PurchaseChangeValue>[0]

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const digest = "d".repeat(64)

function change(
  previous: PurchaseEntity | null,
  fields: Fields,
  approval: ApprovedSubmission | null = null,
  accountId = requester,
  isApprovalWaivedUnderContract = false,
) {
  const command = new PurchaseChangeValue(fields)
  const entry = {
    accountId,
    approval,
    isApprovalWaivedUnderContract,
    noticeDigest: command.notice ? digest : null,
  }

  return previous ? previous.change(command, entry) : PurchaseEntity.open(command, entry)
}

function apply(
  previous: PurchaseEntity | null,
  fields: Fields,
  approval: ApprovedSubmission | null = null,
) {
  const result = change(previous, fields, approval, previous ? approver : requester)
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

function next(previous: PurchaseEntity, patch: Partial<Fields>): Fields {
  return {
    ...omitKeys(previous.version, []),
    expected_revision: previous.revision,
    reason: "Record",
    ...patch,
  }
}

function orderedEntity() {
  const request = apply(null, requested)
  const payload = request.version.approvalPayload!
  return apply(request, ordered(), approvalFor(payload))
}

test("依頼は最初の版だけで、依頼した人を残して取引先と契約の照合を求める", () => {
  const entity = change(null, requested)
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity).toMatchObject({
    requestedBy: requester,
    approval: null,
    rule: null,
  })
  expect(entity.checksReferences).toBe(true)
  expectFailure(
    change(null, { ...requested, expected_revision: 1 }),
    ConflictError,
    "purchase_revision_conflict",
  )
  expectFailure(
    change(null, { ...ordered(), expected_revision: 0 }),
    ConflictError,
    "invalid_purchase_transition",
  )
  const request = apply(null, requested)
  expectFailure(
    change(request, next(request, { change: { type: "revised" } })),
    ConflictError,
    "invalid_purchase_transition",
  )
  expectFailure(
    change(
      request,
      next(request, { change: { type: "revised" }, counterparty_id: crypto.randomUUID() }),
    ),
    ConflictError,
    "invalid_purchase_transition",
  )
  const revised = apply(request, next(request, { change: { type: "revised" }, name: "Rebuild" }))
  expect(revised.requestedBy).toBe(approver)
})

test("発注には直前の依頼の版を本文にした承認が要り、承認した総額を残す", () => {
  const request = apply(null, requested)
  const payload = request.version.approvalPayload!
  expect(payload).toMatchObject({ purchase_id: requested.id, purchase_revision: 1 })
  expectFailure(change(request, ordered()), ConflictError, "purchase_approval_invalid")
  expectFailure(
    change(request, ordered(8), approvalFor(payload)),
    ConflictError,
    "purchase_approval_invalid",
  )
  expectFailure(
    change(request, ordered(), approvalFor({ ...payload, total_minor: 1 })),
    ConflictError,
    "purchase_approval_invalid",
  )
  expectFailure(
    change(request, ordered(), approvalFor({ ...payload, purchase_revision: 2 })),
    ConflictError,
    "purchase_approval_invalid",
  )
  expect(() => approvalFor(payload, { decider: requester })).toThrow("approval_invalid")
  expectFailure(
    change(request, { ...ordered(), lines: requested.lines.slice(0, 1), total_minor: 500000 }),
    ConflictError,
    "invalid_purchase_transition",
  )
  const order = apply(request, ordered(), approvalFor(payload))
  expect(order.version.status).toBe("ordered")
  expect(order).toMatchObject({
    requestedBy: requester,
    approval: { application_number: 7, request_revision: 1, total_minor: 520000 },
    rule: { version: "2026-01-01", subcontract_act: true, payment_limit_days: 60 },
    noticeDigest: digest,
    paymentDeadlineOn: "2026-07-31",
  })
  expect(order.version.approvalPayload).toBeNull()
})

test("宛先は書いたときだけ申請の本文に入り、発注では変えられず、依頼の修正と記録の訂正で変えられる", () => {
  const [first, second] = [crypto.randomUUID(), crypto.randomUUID()]
  const termsOf = (entity: PurchaseEntity) =>
    JSON.parse(entity.version.approvalPayload!.purchase_terms) as Record<string, unknown>
  const plain = apply(null, requested)
  expect(Object.keys(termsOf(plain))).toEqual([
    "name",
    "purpose",
    "counterparty_id",
    "counterparty_revision",
    "counterparty_name",
    "contract",
    "kind",
    "lines",
  ])
  const request = apply(
    plain,
    next(plain, { change: { type: "revised" }, recipient_person_id: first }),
  )
  expect(termsOf(request)).toEqual({ ...termsOf(plain), recipient_person_id: first })
  const approval = approvalFor(request.version.approvalPayload!, {
    author: approver,
    decider: requester,
  })
  const place = (recipient_person_id: string | undefined) =>
    change(request, { ...ordered(), expected_revision: 2, recipient_person_id }, approval)
  for (const recipient of [second, undefined]) {
    expectFailure(place(recipient), ConflictError, "invalid_purchase_transition")
  }
  const order = place(first)
  if (order instanceof ApplicationError) {
    throw order
  }
  expectFailure(
    change(
      order,
      next(order, {
        change: { type: "amended", agreed_on: "2026-06-02" },
        recipient_person_id: second,
      }),
    ),
    ConflictError,
    "invalid_purchase_transition",
  )
  const corrected = apply(
    order,
    next(order, { change: { type: "corrected" }, recipient_person_id: second }),
  )
  expect(corrected.version.recipient_person_id).toBe(second)
})

test("契約を指す依頼だけを、導入先が決めたときに申請番号なしで発注にし、変更は依頼の総額を超えられない", () => {
  const contract = { id: crypto.randomUUID(), revision: 1 }
  const place = (isApprovalWaivedUnderContract: boolean, reference: Fields["contract"]) =>
    change(
      apply(null, { ...requested, contract: reference }),
      { ...ordered(null), contract: reference },
      null,
      requester,
      isApprovalWaivedUnderContract,
    )
  expectFailure(place(false, contract), ConflictError, "purchase_approval_required")
  expectFailure(place(true, null), ConflictError, "purchase_approval_required")
  const order = place(true, contract)
  if (order instanceof ApplicationError) {
    throw order
  }
  expect(order).toMatchObject({
    version: { status: "ordered", contract },
    approval: { application_number: null, request_revision: 1, total_minor: 520000 },
    noticeDigest: digest,
  })
  const amend = (unit_minor: number) =>
    change(
      order,
      next(order, {
        change: { type: "amended", agreed_on: "2026-06-02" },
        lines: [
          { description: "Build", quantity: 1, unit: null, unit_minor, amount_minor: unit_minor },
        ],
        total_minor: unit_minor,
      }),
    )
  expectFailure(amend(520001), ConflictError, "invalid_purchase_transition")
  expect(amend(510000)).toMatchObject({
    version: { contract, total_minor: 510000 },
    approval: { application_number: null, total_minor: 520000 },
  })
  // 申請番号を書いた発注は、契約を指していても承認を確かめる。
  const request = apply(null, { ...requested, contract })
  expectFailure(
    change(request, { ...ordered(), contract }, null, requester, true),
    ConflictError,
    "purchase_approval_invalid",
  )
})

test("明示事項は値か未定の理由と予定の日が要り、手形は選べない", () => {
  const request = apply(null, requested)
  const approval = approvalFor(request.version.approvalPayload!)
  const missing = { ...ordered(), notice: { ...notice, delivery_place: null } }
  expectFailure(change(request, missing, approval), ConflictError, "purchase_notice_incomplete")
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
    () =>
      new PurchaseChangeValue({
        ...ordered(),
        notice: { ...notice, payment_method: "promissory_note" },
      } as unknown as Fields),
  ).toThrow(ZodError)
  expect(
    () =>
      new PurchaseChangeValue({
        ...pending,
        notice: { ...pending.notice, delivery_place: "Office" },
      }),
  ).toThrow(ZodError)
  expectFailure(
    change(request, { ...ordered(), notice: { ...notice, ordered_on: "2025-12-31" } }),
    ConflictError,
    "purchase_approval_invalid",
  )
  expectFailure(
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
    ConflictError,
    "purchase_rule_unavailable",
  )
})

test("支払期日は受領した日を1日目として60日以内で、受領では期日を早めることだけができる", () => {
  const request = apply(null, requested)
  const approval = approvalFor(request.version.approvalPayload!)
  const late = { ...ordered(), notice: { ...notice, payment_due_on: "2026-08-29" } }
  expectFailure(
    change(request, late, approval),
    ConflictError,
    "purchase_payment_due_exceeds_limit",
  )
  const due = { ...notice, payment_due_on: "2026-08-20" }
  const order = apply(request, { ...ordered(), notice: due }, approval)
  const receive = (payment_due_on: string) =>
    next(order, {
      change: { type: "received" },
      status: "received",
      receipts: [{ received_on: "2026-06-10", note: null }],
      notice: { ...due, payment_due_on },
    })
  expectFailure(
    change(order, receive("2026-08-20")),
    ConflictError,
    "purchase_payment_due_exceeds_limit",
  )
  expectFailure(
    change(order, receive("2026-08-09")),
    ConflictError,
    "purchase_payment_due_exceeds_limit",
  )
  expectFailure(change(order, receive("2026-08-21")), ConflictError, "invalid_purchase_transition")
  expect(apply(order, receive("2026-08-08"))).toMatchObject({
    paymentLimitOn: "2026-08-08",
    paymentDeadlineOn: "2026-08-08",
  })
})

test("委託でない物品の購入には支払期日の上限と明示事項の必須を当てず、判定できない規模は対象として扱う", () => {
  const goods = { ...requested, kind: "goods" as const }
  const request = apply(null, goods)
  const approval = approvalFor(request.version.approvalPayload!)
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
  const unknownApproval = approvalFor(unknownRequest.version.approvalPayload!)
  const unknownOrder = { ...ordered(), id: unknown.id, scale: unknown.scale }
  expectFailure(
    change(unknownRequest, { ...unknownOrder, notice: bare }, unknownApproval),
    ConflictError,
    "purchase_notice_incomplete",
  )
  expect(apply(unknownRequest, unknownOrder, unknownApproval).rule).toMatchObject({
    subcontract_act: true,
    freelance_act: true,
    payment_limit_days: 60,
  })
})

test("検査で不合格ならやり直しになり、上限は最初の受領日から数える", () => {
  const order = orderedEntity()
  const first = { received_on: "2026-06-10", note: null }
  const received = apply(
    order,
    next(order, { change: { type: "received" }, status: "received", receipts: [first] }),
  )
  const rejected = { inspected_on: "2026-06-12", result: "rejected" as const, note: "Broken" }
  expect(
    () =>
      new PurchaseChangeValue(
        next(received, {
          change: { type: "inspected" },
          status: "redo",
          inspections: [{ ...rejected, note: null }],
        }),
      ),
  ).toThrow(ZodError)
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
  expect(again.paymentLimitOn).toBe("2026-08-08")
  const accepted = apply(
    again,
    next(again, {
      change: { type: "inspected" },
      status: "accepted",
      inspections: [rejected, { inspected_on: "2026-06-21", result: "accepted", note: null }],
    }),
  )
  expectFailure(
    change(
      accepted,
      next(accepted, {
        change: { type: "nonconformity_notified" },
        nonconformities: [{ notified_on: "2026-06-01", description: "Defect" }],
      }),
    ),
    ConflictError,
    "invalid_purchase_transition",
  )
  const notified = apply(
    accepted,
    next(accepted, {
      change: { type: "nonconformity_notified" },
      nonconformities: [{ notified_on: "2026-09-01", description: "Defect found later" }],
    }),
  )
  expect(notified.version.nonconformities).toHaveLength(1)
  expectFailure(
    change(
      accepted,
      next(accepted, {
        change: { type: "cancelled" },
        status: "cancelled",
        receipts: [],
        inspections: [],
      }),
    ),
    ConflictError,
    "invalid_purchase_transition",
  )
})

test("価格の協議は申し出と応答を順に記録し、支払いの事実を一度だけ記録する", () => {
  const order = orderedEntity()
  const request = { requested_on: "2026-06-05", request: "Material costs rose" }
  const open = { ...request, responded_on: null, response: null, outcome: null }
  const asked = apply(
    order,
    next(order, { change: { type: "negotiation_requested" }, negotiations: [open] }),
  )
  expect(
    () =>
      new PurchaseChangeValue(
        next(asked, { change: { type: "negotiation_requested" }, negotiations: [open, open] }),
      ),
  ).toThrow(ZodError)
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
  expectFailure(
    change(
      answered,
      next(answered, {
        change: { type: "negotiation_responded" },
        negotiations: [{ ...answer, response: "Other" }],
      }),
    ),
    ConflictError,
    "invalid_purchase_transition",
  )
  const payment = {
    paid_on: "2026-07-31",
    amount_minor: 520000,
    method: "bank_transfer" as const,
    note: null,
  }
  const paid = apply(answered, next(answered, { change: { type: "paid" }, payment }))
  expect(paid.paymentDeadlineOn).toBeNull()
  expectFailure(
    change(paid, next(paid, { change: { type: "paid" } })),
    ConflictError,
    "invalid_purchase_transition",
  )
  expectFailure(
    change(
      paid,
      next(paid, { change: { type: "amended", agreed_on: "2026-08-01" }, name: "Changed" }),
    ),
    ConflictError,
    "invalid_purchase_transition",
  )
})

test("変更は承認した総額を超えられず、訂正は記録の形を変えず、取消は受領の前だけ", () => {
  const order = orderedEntity()
  const raise = {
    lines: [
      { description: "Build", quantity: 1, unit: null, unit_minor: 530000, amount_minor: 530000 },
    ],
    total_minor: 530000,
  }
  expectFailure(
    change(order, next(order, { change: { type: "amended", agreed_on: "2026-06-02" }, ...raise })),
    ConflictError,
    "invalid_purchase_transition",
  )
  const cut = {
    lines: [
      { description: "Build", quantity: 1, unit: null, unit_minor: 480000, amount_minor: 480000 },
    ],
    total_minor: 480000,
  }
  expectFailure(
    change(order, next(order, { change: { type: "amended", agreed_on: "2026-05-01" }, ...cut })),
    ConflictError,
    "invalid_purchase_transition",
  )
  const amended = apply(
    order,
    next(order, { change: { type: "amended", agreed_on: "2026-06-02" }, ...cut }),
  )
  expect(amended).toMatchObject({
    version: { total_minor: 480000 },
    approval: { total_minor: 520000 },
  })
  expectFailure(
    change(
      amended,
      next(amended, {
        change: { type: "corrected" },
        lines: [{ ...cut.lines[0]!, description: "Other" }],
      }),
    ),
    ConflictError,
    "invalid_purchase_transition",
  )
  expectFailure(
    change(amended, next(amended, { change: { type: "corrected" } })),
    ConflictError,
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
  expect(cancelled.paymentDeadlineOn).toBeNull()
  expectFailure(
    change(cancelled, next(cancelled, { name: "Again" })),
    ConflictError,
    "purchase_cancelled",
  )
})

test("明細、受領、検査、協議の件数と、申請の本文の長さで断らない", () => {
  const lines = Array.from({ length: 200 }, (_, index) => ({
    description: `Part ${index + 1} ${"x".repeat(80)}`,
    quantity: 1,
    unit: null,
    unit_minor: 1000,
    amount_minor: 1000,
  }))
  const request = apply(null, { ...requested, lines, total_minor: 200000 })
  const payload = request.version.approvalPayload!
  expect(payload.purchase_terms.length).toBeGreaterThan(10000)
  let purchase = apply(request, { ...ordered(), lines, total_minor: 200000 }, approvalFor(payload))
  for (let round = 1; round <= 30; round += 1) {
    purchase = apply(
      purchase,
      next(purchase, {
        change: { type: "received" },
        status: "received",
        receipts: [...purchase.version.receipts, { received_on: "2026-06-10", note: null }],
      }),
    )
    const result = round === 30 ? "accepted" : "rejected"
    purchase = apply(
      purchase,
      next(purchase, {
        change: { type: "inspected" },
        status: round === 30 ? "accepted" : "redo",
        inspections: [
          ...purchase.version.inspections,
          { inspected_on: "2026-06-10", result, note: "Checked" },
        ],
      }),
    )
  }
  for (let round = 1; round <= 30; round += 1) {
    const asked = { requested_on: "2026-06-13", request: "Costs rose" }
    purchase = apply(
      purchase,
      next(purchase, {
        change: { type: "negotiation_requested" },
        negotiations: [
          ...purchase.version.negotiations,
          { ...asked, responded_on: null, response: null, outcome: null },
        ],
      }),
    )
    purchase = apply(
      purchase,
      next(purchase, {
        change: { type: "negotiation_responded" },
        negotiations: [
          ...purchase.version.negotiations.slice(0, -1),
          { ...asked, responded_on: "2026-06-14", response: "Keep price", outcome: "declined" },
        ],
      }),
    )
    purchase = apply(
      purchase,
      next(purchase, {
        change: { type: "nonconformity_notified" },
        nonconformities: [
          ...purchase.version.nonconformities,
          { notified_on: "2026-06-20", description: "Defect" },
        ],
      }),
    )
  }
  expect(purchase.version.receipts).toHaveLength(30)
  expect(purchase.version.inspections).toHaveLength(30)
  expect(purchase.version.negotiations).toHaveLength(30)
  expect(purchase.version.nonconformities).toHaveLength(30)
})

test("導入の前に済んだ発注は、契約の残額を確かめない", () => {
  const { version, requestedBy, rule, noticeDigest } = orderedEntity()
  const approval = { application_number: null, request_revision: 1, total_minor: 1 }
  const props = { version, requestedBy, rule, noticeDigest, approval }

  expect(new PurchaseEntity(props).needsContractLimit).toBe(true)
  expect(new PurchaseEntity({ ...props, isPriorOrder: true }).needsContractLimit).toBe(false)
})
