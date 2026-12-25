import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { InvoiceTaxingValue } from "@open-base/core/accounting/invoice/domain/values/invoice-taxing.value"
import {
  accepted,
  approvalFor,
  changed,
  approver,
  contextOf,
  customer,
  draftOf,
  draftEntity,
  issuer,
  lineOf,
  preparer,
  taxOf,
} from "@open-base/core/accounting/invoice/test/invoice.test-support"

type Fields = ConstructorParameters<typeof InvoiceChangeValue>[0]
type Original = NonNullable<Parameters<InvoiceEntity["change"]>[1]["original"]>

function issuing(draft: InvoiceEntity, number = 7): Fields {
  return {
    ...draft.version,
    expected_revision: draft.revision,
    status: "issued",
    change: { type: "issued", application_number: number },
    reason: "Issue",
  }
}

function issuedEntity(command: Fields = draftOf(), original: Original | null = null) {
  const draft = changed(null, command, contextOf(command, { original }))
  if (draft instanceof ApplicationError) {
    throw draft
  }
  const issued = changed(draft, issuing(draft), {
    ...contextOf(command, { original }),
    accountId: approver,
    drafting: null,
    approval: approvalFor(draft.approvalPayload!),
  })
  if (issued instanceof ApplicationError) {
    throw issued
  }
  return issued
}

function originalOf(entity: InvoiceEntity, extra: Partial<Fields> = {}): Original {
  return {
    invoice: new InvoiceChangeValue({ ...entity.version, ...extra }),
    taxing: entity.taxing,
    returned: [],
  }
}

const voiding = { status: "voided", change: { type: "voided", application_number: 9 } } as const

function returnOf(original: InvoiceEntity, lines = original.version.lines): Fields {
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
  const entity = changed(null, command, contextOf(command))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  // 明細ごとでなく、税率ごとに一回だけ切り捨てる。10%の組は2000円で200円、8%の組は2002円で160円。
  expect(entity.taxing.tax.groups.map((group) => group.tax_minor)).toEqual([200, 160])
  expect(entity.taxing.tax.total_minor).toBe(4362)
  expect(entity.preparedBy).toBe(preparer)
  expect(entity.approval).toBeNull()
  expect(entity.taxing.issuer.registration_number).toBe("T0000000000000")
  expect(entity.checksReferences).toBe(true)
})

test("税額が明細と一致しない下書き、合計が0円の下書き、計算の無い下書きは作らない", () => {
  const command = draftOf()
  const other = taxOf([lineOf(20000)])
  expect(
    changed(null, command, contextOf(command, { drafting: { issuer, tax: other } })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_tax_mismatch" })
  const inclusive = taxOf(command.lines, "inclusive")
  expect(
    changed(null, command, contextOf(command, { drafting: { issuer, tax: inclusive } })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_tax_mismatch" })
  const unregistered = { ...issuer, registration_number: "0000000000000" }
  expect(
    changed(
      null,
      command,
      contextOf(command, { drafting: { issuer: unregistered, tax: taxOf(command.lines) } }),
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_tax_mismatch" })
  const zero = draftOf({ lines: [lineOf(0)] })
  expect(changed(null, zero, contextOf(zero))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_amount_invalid",
  })
  expect(changed(null, command, contextOf(command, { drafting: null }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_tax_mismatch",
  })
})

test("交付は本人以外が承認した直前の版だけで、交付した内容と税額を変えない", () => {
  const draft = draftEntity()
  const payload = draft.approvalPayload!
  expect(payload).toMatchObject({ invoice_action: "issue", invoice_record_revision: 1 })
  const issued = changed(draft, issuing(draft), {
    ...contextOf(draft.version),
    accountId: approver,
    drafting: null,
    approval: approvalFor(payload),
  })
  if (issued instanceof ApplicationError) {
    throw issued
  }
  expect(issued.version.status).toBe("issued")
  expect(issued.preparedBy).toBe(preparer)
  expect(issued.approval).toEqual({ application_number: 7, invoice_revision: 1 })
  expect(issued.taxing).toEqual(draft.taxing)
  const altered = { ...issuing(draft), note: "Changed" }
  expect(
    changed(draft, altered, { ...contextOf(draft.version), approval: approvalFor(payload) }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_invoice_transition" })
  // 送る相手の連絡先も交付する内容に含め、承認した版から変えない。
  const redirected = { ...issuing(draft), contact: { id: crypto.randomUUID(), revision: 1 } }
  expect(
    changed(draft, redirected, {
      ...contextOf(draft.version),
      approval: approvalFor(payload),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_invoice_transition" })
  expect(
    changed(draft, issuing(draft), { ...contextOf(draft.version), approval: null }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_approval_invalid" })
  expect(
    changed(draft, issuing(draft, 8), {
      ...contextOf(draft.version),
      approval: approvalFor(payload),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_approval_invalid" })
  const stale = approvalFor({ ...payload, invoice_record_revision: 2 })
  expect(
    changed(draft, issuing(draft), { ...contextOf(draft.version), approval: stale }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_approval_invalid" })
})

test("交付した請求書は取消だけを受け、取り消した請求書と取り消した下書きには版を足さない", () => {
  const issued = issuedEntity()
  const command = issued.version
  const revise = {
    ...command,
    expected_revision: 2,
    status: "draft",
    change: { type: "revised" },
  } as const
  expect(changed(issued, revise, contextOf(revise))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_final",
  })
  const payload = issued.approvalPayload!
  expect(payload).toMatchObject({ invoice_action: "void", invoice_record_revision: 2 })
  const voiding = {
    ...command,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: 9 },
    reason: "Wrong amount",
  } as const
  const voided = changed(issued, voiding, {
    ...contextOf(voiding),
    accountId: preparer,
    drafting: null,
    approval: approvalFor(payload, { number: 9 }),
  })
  if (voided instanceof ApplicationError) {
    throw voided
  }
  expect(voided.version.status).toBe("voided")
  expect(voided.approval).toMatchObject({ invoice_revision: 2 })
  expect(voided.checksReferences).toBe(false)
  const again = { ...voiding, expected_revision: 3 }
  expect(changed(voided, again, contextOf(again))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_final",
  })
  expect(voided.approvalPayload).toBeNull()
})

test("会社が付けた番号は、訂正で後から付けられ、付けた後は変えられず、付けた請求書の申請の本文にだけ載る", () => {
  const revise = (previous: InvoiceEntity, number?: string) => {
    const command: Fields = {
      ...previous.version,
      number,
      expected_revision: previous.revision,
      change: { type: "revised" },
    }
    return changed(previous, command, contextOf(command))
  }
  const draft = draftEntity()
  expect(draft.approvalPayload!.invoice_terms).toBe(
    '{"kind":"invoice","counterparty":"Buyer","issued_on":"2027-04-10","due_on":"2027-05-31","total_minor":11000,"tax_minor":1000,"line_count":1,"original":null}',
  )
  const numbered = revise(draft, "INV-001")
  if (numbered instanceof ApplicationError) {
    throw numbered
  }
  expect(JSON.parse(numbered.approvalPayload!.invoice_terms)).toMatchObject({ number: "INV-001" })
  const altered = { ...issuing(numbered), number: "INV-002" }
  for (const refused of [
    revise(numbered, "INV-002"),
    revise(numbered),
    changed(numbered, altered, {
      ...contextOf(altered),
      approval: approvalFor(numbered.approvalPayload!),
    }),
  ]) {
    expect(refused).toMatchObject({
      constructor: ConflictError,
      code: "invalid_invoice_transition",
    })
  }
})

test("取り消した請求書を修正して交付し直す請求書は、同じ相手の取り消した請求書だけを指す", () => {
  const issued = issuedEntity()
  const correction = draftOf({ original: { invoice_id: issued.id }, lines: [lineOf(9000)] })
  const voided = originalOf(issued, voiding)
  expect(changed(null, correction, contextOf(correction, { original: voided }))).toBeInstanceOf(
    InvoiceEntity,
  )
  expect(
    changed(null, correction, contextOf(correction, { original: originalOf(issued) })),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_original_invalid" })
  expect(changed(null, correction, contextOf(correction, { original: null }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_original_invalid",
  })
  const other = originalOf(issued, {
    ...voiding,
    counterparty: { ...customer, id: crypto.randomUUID() },
  })
  expect(changed(null, correction, contextOf(correction, { original: other }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_original_invalid",
  })
})

test("返還の請求書は交付した元の請求書の税率の組ごとに、既に返した額と合わせて元の額を超えない", () => {
  const issued = issuedEntity(draftOf({ lines: [lineOf(10000), lineOf(5000, "reduced_food")] }))
  const target = originalOf(issued)
  const partial = returnOf(issued, [lineOf(3000)])
  const entity = changed(null, partial, contextOf(partial, { original: target }))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.version.kind).toBe("return")
  expect(entity.taxing.tax.total_minor).toBe(3300)
  // 税抜7273円の組は税込8000円で、残りは3000円になる。
  const returned = {
    ...target,
    returned: [new InvoiceTaxingValue({ issuer, tax: taxOf([lineOf(7273)]) })],
  }
  expect(changed(null, partial, contextOf(partial, { original: returned }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_return_exceeds",
  })
  const food = returnOf(issued, [lineOf(6000, "reduced_food")])
  expect(changed(null, food, contextOf(food, { original: target }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_return_exceeds",
  })
  const absent = {
    ...target,
    taxing: new InvoiceTaxingValue({ issuer, tax: taxOf([lineOf(10000)]) }),
  }
  const missing = returnOf(issued, [lineOf(100, "reduced_food")])
  expect(changed(null, missing, contextOf(missing, { original: absent }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_return_exceeds",
  })
  const voided = originalOf(issued, voiding)
  expect(changed(null, partial, contextOf(partial, { original: voided }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_original_invalid",
  })
  const earlier = { ...partial, issued_on: "2027-04-01" }
  expect(changed(null, earlier, contextOf(earlier, { original: target }))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_original_invalid",
  })
})

test("返還の請求書は元の請求書を指し、期日と取引の元を持たず、元の取引の日付で税率を選ぶ", () => {
  const issued = issuedEntity()
  const valid = returnOf(issued)
  expect(accepted(valid)).toBe(true)
  for (const invalid of [
    { ...valid, original: null },
    { ...valid, due_on: "2027-05-31" },
    { ...valid, lines: [lineOf(1000)] },
    { ...valid, basis: { type: "order" as const, order_id: crypto.randomUUID() } },
  ]) {
    expect(accepted(invalid)).toBe(false)
  }
  expect(accepted(draftOf({ due_on: "2027-04-01" }))).toBe(false)
  expect(accepted(draftOf({ due_on: null }))).toBe(false)
  expect(accepted(draftOf({ lines: [{ ...lineOf(1000), amount_minor: 999 }] }))).toBe(false)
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
  expect(changed(null, command, contextOf(command, { order }))).toBeInstanceOf(InvoiceEntity)
  for (const mismatch of [
    null,
    { ...order, customer_id: crypto.randomUUID() },
    { ...order, currency: "USD" },
    { ...order, lines: [{ ...order.lines[0]!, quantity: 3 }] },
    { ...order, lines: [] },
  ]) {
    expect(changed(null, command, contextOf(command, { order: mismatch }))).toMatchObject({
      constructor: ConflictError,
      code: "invoice_order_mismatch",
    })
  }
  expect(accepted({ ...command, lines: [line, { ...line }] })).toBe(false)
  expect(accepted({ ...command, lines: [lineOf(500)] })).toBe(false)
})

test("古い版、別の請求書、下書きでない最初の版、種類や元を変える訂正は受けない", () => {
  const draft = draftEntity()
  const command = draft.version
  const revise = { ...command, expected_revision: 1, change: { type: "revised" } } as const
  expect(changed(draft, { ...revise, expected_revision: 0 }, contextOf(revise))).toMatchObject({
    constructor: ConflictError,
    code: "invoice_revision_conflict",
  })
  expect(changed(draft, { ...revise, id: crypto.randomUUID() }, contextOf(revise))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_invoice_transition",
  })
  const first = { ...command, change: { type: "revised" } } as const
  expect(changed(null, first, contextOf(first))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_invoice_transition",
  })
  const moved = { ...revise, original: { invoice_id: crypto.randomUUID() } }
  expect(changed(draft, moved, contextOf(moved))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_invoice_transition",
  })
  const revised = changed(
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
  expect(revised.taxing.tax.total_minor).toBe(22000)
  expect(revised.preparedBy).toBe(approver)
  const discard = {
    ...command,
    expected_revision: 1,
    status: "discarded",
    change: { type: "discarded" },
  } as const
  const discarded = changed(draft, discard, { ...contextOf(discard), drafting: null })
  if (discarded instanceof ApplicationError) {
    throw discarded
  }
  expect(discarded.version.status).toBe("discarded")
  expect(discarded.checksReferences).toBe(false)
})
