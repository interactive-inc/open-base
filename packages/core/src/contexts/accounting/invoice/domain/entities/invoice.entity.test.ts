import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import {
  type InvoiceSnapshot,
  InvoiceEntity,
} from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import type { InvoiceOriginalTarget } from "@open-base/core/accounting/invoice/domain/services/check-invoice-original.service"
import { invoiceTaxRules } from "@open-base/core/accounting/invoice/lib/invoice-tax-rules"
import {
  approvalFor,
  approver,
  contextOf,
  customer,
  draftOf,
  draftSnapshot,
  issuer,
  lineOf,
  preparer,
  taxOf,
} from "@open-base/core/accounting/invoice/test/invoice.test-support"

function issuing(draft: InvoiceSnapshot, number = 7): Readonly<InvoiceChangeValue> {
  return {
    ...InvoiceEntity.commandOf(draft),
    expected_revision: draft.expected_revision + 1,
    status: "issued",
    change: { type: "issued", application_number: number },
    reason: "Issue",
  }
}

function issuedSnapshot(
  command: Readonly<InvoiceChangeValue> = draftOf(),
  original?: InvoiceOriginalTarget,
) {
  const draft = InvoiceEntity.change(null, command, contextOf(command, { original }))
  if (draft instanceof ApplicationError) {
    throw draft
  }
  const issued = InvoiceEntity.change(draft.toSnapshot(), issuing(draft.toSnapshot()), {
    ...contextOf(command, { original }),
    accountId: approver,
    drafting: null,
    approval: approvalFor(InvoiceEntity.approvalPayloadOf(draft.toSnapshot())!),
  })
  if (issued instanceof ApplicationError) {
    throw issued
  }
  return issued.toSnapshot()
}

function originalOf(
  snapshot: InvoiceSnapshot,
  extra: Partial<InvoiceOriginalTarget> = {},
): InvoiceOriginalTarget {
  return {
    kind: snapshot.kind,
    status: snapshot.status,
    counterparty_id: snapshot.counterparty.id,
    issued_on: snapshot.issued_on,
    tax_result: snapshot.tax_result,
    returned: [],
    ...extra,
  }
}

function returnOf(original: InvoiceSnapshot, lines = original.lines): Readonly<InvoiceChangeValue> {
  return draftOf({
    kind: "return",
    original: { invoice_id: original.id },
    due_on: null,
    issued_on: "2027-04-20",
    lines: lines.map((line) => ({ ...line, tax: { ...line.tax, date_basis: "original_sale" } })),
  })
}

test("下書きは計算した税額を写し、税率の組ごとの合計を請求書の合計にする", () => {
  const command = draftOf({
    lines: [lineOf(1001), lineOf(999), lineOf(1001, "reduced_food"), lineOf(1001, "reduced_food")],
  })
  const entity = InvoiceEntity.change(null, command, contextOf(command))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  // 明細ごとでなく、税率ごとに一回だけ切り捨てる。10%の組は2000円で200円、8%の組は2002円で160円。
  expect(entity.taxResult.groups.map((group) => group.tax_minor)).toEqual([200, 160])
  expect(entity.toSnapshot()).toMatchObject({
    total_minor: 4362,
    prepared_by: preparer,
    approval: null,
    issuer: { registration_number: "T0000000000000" },
  })
  expect(entity.checksReferences).toBe(true)
})

test("税額が明細と一致しない下書き、合計が0円の下書き、計算の無い下書きは作らない", () => {
  const command = draftOf()
  const other = taxOf([lineOf(20000)])
  expect(
    InvoiceEntity.change(null, command, contextOf(command, { drafting: { issuer, tax: other } })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_tax_mismatch" })
  const inclusive = taxOf(command.lines, "inclusive")
  expect(
    InvoiceEntity.change(
      null,
      command,
      contextOf(command, { drafting: { issuer, tax: inclusive } }),
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_tax_mismatch" })
  const unregistered = { ...issuer, registration_number: "0000000000000" }
  expect(
    InvoiceEntity.change(
      null,
      command,
      contextOf(command, { drafting: { issuer: unregistered, tax: taxOf(command.lines) } }),
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_tax_mismatch" })
  const zero = draftOf({ lines: [lineOf(0)] })
  expect(InvoiceEntity.change(null, zero, contextOf(zero))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_amount_invalid",
  })
  expect(InvoiceEntity.change(null, command, contextOf(command, { drafting: null }))).toMatchObject(
    { constructor: ConflictError, code: "invoice_tax_mismatch" },
  )
})

test("交付は本人以外が承認した直前の版だけで、交付した内容と税額を変えない", () => {
  const draft = draftSnapshot()
  const payload = InvoiceEntity.approvalPayloadOf(draft)!
  expect(payload).toMatchObject({ invoice_action: "issue", invoice_record_revision: 1 })
  const issued = InvoiceEntity.change(draft, issuing(draft), {
    ...contextOf(draft),
    accountId: approver,
    drafting: null,
    approval: approvalFor(payload),
  })
  if (issued instanceof ApplicationError) {
    throw issued
  }
  expect(issued.toSnapshot()).toMatchObject({
    status: "issued",
    prepared_by: preparer,
    approval: { application_number: 7, invoice_revision: 1 },
    tax_result: draft.tax_result,
  })
  const changed = { ...issuing(draft), note: "Changed" }
  expect(
    InvoiceEntity.change(draft, changed, { ...contextOf(draft), approval: approvalFor(payload) }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_invoice_transition" })
  // 送る相手の連絡先も交付する内容に含め、承認した版から変えない。
  const redirected = { ...issuing(draft), contact: { id: crypto.randomUUID(), revision: 1 } }
  expect(
    InvoiceEntity.change(draft, redirected, {
      ...contextOf(draft),
      approval: approvalFor(payload),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_invoice_transition" })
  expect(
    InvoiceEntity.change(draft, issuing(draft), { ...contextOf(draft), approval: null }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_approval_invalid" })
  expect(
    InvoiceEntity.change(draft, issuing(draft, 8), {
      ...contextOf(draft),
      approval: approvalFor(payload),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_approval_invalid" })
  const stale = approvalFor({ ...payload, invoice_record_revision: 2 })
  expect(
    InvoiceEntity.change(draft, issuing(draft), { ...contextOf(draft), approval: stale }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_approval_invalid" })
})

test("交付した請求書は取消だけを受け、取り消した請求書と取り消した下書きには版を足さない", () => {
  const issued = issuedSnapshot()
  const command = InvoiceEntity.commandOf(issued)
  const revise = {
    ...command,
    expected_revision: 2,
    status: "draft",
    change: { type: "revised" },
  } as const
  expect(InvoiceEntity.change(issued, revise, contextOf(revise))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_final",
  })
  const payload = InvoiceEntity.approvalPayloadOf(issued)!
  expect(payload).toMatchObject({ invoice_action: "void", invoice_record_revision: 2 })
  const voiding = {
    ...command,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: 9 },
    reason: "Wrong amount",
  } as const
  const voided = InvoiceEntity.change(issued, voiding, {
    ...contextOf(voiding),
    accountId: preparer,
    drafting: null,
    approval: approvalFor(payload, { number: 9 }),
  })
  if (voided instanceof ApplicationError) {
    throw voided
  }
  expect(voided.toSnapshot()).toMatchObject({
    status: "voided",
    approval: { invoice_revision: 2 },
  })
  expect(voided.checksReferences).toBe(false)
  const again = { ...voiding, expected_revision: 3 }
  expect(InvoiceEntity.change(voided.toSnapshot(), again, contextOf(again))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_final",
  })
  expect(InvoiceEntity.approvalPayloadOf(voided.toSnapshot())).toBeNull()
})

test("取り消した請求書を修正して交付し直す請求書は、同じ相手の取り消した請求書だけを指す", () => {
  const issued = issuedSnapshot()
  const correction = draftOf({ original: { invoice_id: issued.id }, lines: [lineOf(9000)] })
  const voided = originalOf(issued, { status: "voided" })
  expect(
    typeof InvoiceEntity.change(null, correction, contextOf(correction, { original: voided })),
  ).toBe("object")
  expect(
    InvoiceEntity.change(null, correction, contextOf(correction, { original: originalOf(issued) })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_original_invalid" })
  expect(
    InvoiceEntity.change(null, correction, contextOf(correction, { original: null })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_original_invalid" })
  const other = { ...voided, counterparty_id: crypto.randomUUID() }
  expect(
    InvoiceEntity.change(null, correction, contextOf(correction, { original: other })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_original_invalid" })
})

test("返還の請求書は交付した元の請求書の税率の組ごとに、既に返した額と合わせて元の額を超えない", () => {
  const issued = issuedSnapshot(draftOf({ lines: [lineOf(10000), lineOf(5000, "reduced_food")] }))
  const target = originalOf(issued)
  const partial = returnOf(issued, [lineOf(3000)])
  const entity = InvoiceEntity.change(null, partial, contextOf(partial, { original: target }))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.toSnapshot()).toMatchObject({
    kind: "return",
    total_minor: 3300,
  })
  const standard = invoiceTaxRules.groupKey(issued.tax_result.groups[0]!)
  const returned = { ...target, returned: [{ key: standard, total_minor: 8000 }] }
  expect(
    InvoiceEntity.change(null, partial, contextOf(partial, { original: returned })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_return_exceeds" })
  const food = returnOf(issued, [lineOf(6000, "reduced_food")])
  expect(InvoiceEntity.change(null, food, contextOf(food, { original: target }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_return_exceeds",
  })
  const absent = { ...target, tax_result: taxOf([lineOf(10000)]) }
  const missing = returnOf(issued, [lineOf(100, "reduced_food")])
  expect(
    InvoiceEntity.change(null, missing, contextOf(missing, { original: absent })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_return_exceeds" })
  const voided = { ...target, status: "voided" as const }
  expect(
    InvoiceEntity.change(null, partial, contextOf(partial, { original: voided })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_original_invalid" })
  const earlier = { ...partial, issued_on: "2027-04-01" }
  expect(
    InvoiceEntity.change(null, earlier, contextOf(earlier, { original: target })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_original_invalid" })
})

test("返還の請求書は元の請求書を指し、期日と取引の元を持たず、元の取引の日付で税率を選ぶ", () => {
  const issued = issuedSnapshot()
  const valid = returnOf(issued)
  expect(InvoiceChangeValue.schema.safeParse(valid).success).toBe(true)
  for (const invalid of [
    { ...valid, original: null },
    { ...valid, due_on: "2027-05-31" },
    { ...valid, lines: [lineOf(1000)] },
    { ...valid, basis: { type: "order", order_id: crypto.randomUUID() } },
  ]) {
    expect(InvoiceChangeValue.schema.safeParse(invalid).success).toBe(false)
  }
  expect(InvoiceChangeValue.schema.safeParse(draftOf({ due_on: "2027-04-01" })).success).toBe(false)
  expect(InvoiceChangeValue.schema.safeParse(draftOf({ due_on: null })).success).toBe(false)
  expect(
    InvoiceChangeValue.schema.safeParse(
      draftOf({ lines: [{ ...lineOf(1000), amount_minor: 999 }] }),
    ).success,
  ).toBe(false)
})

test("受注から作る請求書は受注の顧客に、合意した明細をそのまま写して請求する", () => {
  const order = {
    customer_id: customer.id,
    currency: "JPY",
    lines: [{ offering_name: "Plan", quantity: 2, unit_minor: 5000, discount_minor: 1000 }],
  }
  const line = lineOf(9000, "standard", {
    description: "Plan",
    quantity: 2,
    unit_minor: 5000,
    discount_minor: 1000,
    order_line: 1,
  })
  const command = draftOf({
    basis: { type: "order", order_id: crypto.randomUUID() },
    lines: [line, lineOf(500, "standard", { description: "Shipping" })],
  })
  expect(typeof InvoiceEntity.change(null, command, contextOf(command, { order }))).toBe("object")
  for (const mismatch of [
    null,
    { ...order, customer_id: crypto.randomUUID() },
    { ...order, currency: "USD" },
    { ...order, lines: [{ ...order.lines[0]!, quantity: 3 }] },
    { ...order, lines: [] },
  ]) {
    expect(
      InvoiceEntity.change(null, command, contextOf(command, { order: mismatch })),
    ).toMatchObject({ constructor: ConflictError, code: "invoice_order_mismatch" })
  }
  expect(
    InvoiceChangeValue.schema.safeParse({ ...command, lines: [line, { ...line }] }).success,
  ).toBe(false)
  expect(InvoiceChangeValue.schema.safeParse({ ...command, lines: [lineOf(500)] }).success).toBe(
    false,
  )
})

test("古い版、別の請求書、下書きでない最初の版、種類や元を変える訂正は受けない", () => {
  const draft = draftSnapshot()
  const command = InvoiceEntity.commandOf(draft)
  const revise = { ...command, expected_revision: 1, change: { type: "revised" } } as const
  expect(
    InvoiceEntity.change(draft, { ...revise, expected_revision: 0 }, contextOf(revise)),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_revision_conflict" })
  expect(
    InvoiceEntity.change(draft, { ...revise, id: crypto.randomUUID() }, contextOf(revise)),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_invoice_transition" })
  const first = { ...command, change: { type: "revised" } } as const
  expect(InvoiceEntity.change(null, first, contextOf(first))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_invoice_transition",
  })
  const moved = { ...revise, original: { invoice_id: crypto.randomUUID() } }
  expect(InvoiceEntity.change(draft, moved, contextOf(moved))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_invoice_transition",
  })
  const revised = InvoiceEntity.change(
    draft,
    { ...revise, lines: [lineOf(20000)] },
    {
      ...contextOf({ ...revise, lines: [lineOf(20000)] }),
      accountId: approver,
    },
  )
  if (revised instanceof ApplicationError) {
    throw revised
  }
  expect(revised.toSnapshot()).toMatchObject({
    total_minor: 22000,
    prepared_by: approver,
  })
  const discard = {
    ...command,
    expected_revision: 1,
    status: "discarded",
    change: { type: "discarded" },
  } as const
  const discarded = InvoiceEntity.change(draft, discard, { ...contextOf(discard), drafting: null })
  if (discarded instanceof ApplicationError) {
    throw discarded
  }
  expect(discarded.status).toBe("discarded")
  expect(discarded.checksReferences).toBe(false)
})
