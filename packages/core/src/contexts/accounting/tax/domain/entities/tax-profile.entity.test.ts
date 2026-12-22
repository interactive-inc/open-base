import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import {
  TaxProfileEntity,
  type TaxProfileSnapshot,
} from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import { RegistrationOnService } from "@open-base/core/accounting/tax/domain/services/registration-on.service"
import { TaxProfileChangeValue } from "@open-base/core/accounting/tax/domain/values/tax-profile-change.value"

const counterparty = crypto.randomUUID()
const supplier: Readonly<TaxProfileChangeValue> = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Supplier",
  subject: {
    type: "counterparty",
    counterparty_id: counterparty,
    counterparty_revision: 1,
    counterparty_name: "Example Supplier",
  },
  taxable: "taxable",
  registrations: [{ number: "T1234567890123", effective_on: "2023-10-01", expires_on: null }],
  confirmation: { checked_on: "2026-12-01", source: "public_registry", note: null },
  invoice_rounding: null,
  status: "active",
  change: { type: "registered" },
  reason: "Checked the registry",
}
const self: Readonly<TaxProfileChangeValue> = {
  ...supplier,
  id: crypto.randomUUID(),
  name: "Example Company",
  subject: { type: "self" },
  confirmation: null,
  invoice_rounding: "floor",
}

function saved(command: Readonly<TaxProfileChangeValue>): TaxProfileSnapshot {
  const entity = TaxProfileEntity.change(null, command)
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity.toSnapshot()
}
const next = (overrides: Partial<TaxProfileChangeValue>): Readonly<TaxProfileChangeValue> => ({
  ...supplier,
  expected_revision: 1,
  change: { type: "updated" },
  reason: "Rechecked",
  ...overrides,
})

test("最初の版は登録で、相手を一つの文字列にして残し、取引先は版を照合する", () => {
  expect(saved(supplier).subject_key).toBe(`counterparty:${counterparty}`)
  expect(saved(self).subject_key).toBe("self")
  const entity = TaxProfileEntity.change(null, supplier)
  expect(entity instanceof TaxProfileEntity && entity.checksCounterparty).toBe(true)
  const own = TaxProfileEntity.change(null, self)
  expect(own instanceof TaxProfileEntity && own.checksCounterparty).toBe(false)
  expect(TaxProfileEntity.change(null, { ...supplier, change: { type: "updated" } })).toMatchObject(
    { constructor: ConflictError, code: "invalid_tax_profile_transition" },
  )
  expect(TaxProfileEntity.change(null, { ...supplier, expected_revision: 1 })).toMatchObject({
    constructor: ConflictError,
    code: "tax_profile_revision_conflict",
  })
})

test("変更は終わった登録の期間を書き換えず、効力を失う日と新しい期間だけを足せる", () => {
  const previous = saved(supplier)
  const ended = [{ ...supplier.registrations[0]!, expires_on: "2027-04-01" }]
  expect(
    TaxProfileEntity.change(previous, next({ registrations: ended, taxable: "exempt" })),
  ).toBeInstanceOf(TaxProfileEntity)
  const renewed = [
    ...ended,
    { number: "T1234567890123", effective_on: "2027-10-01", expires_on: null },
  ]
  expect(TaxProfileEntity.change(previous, next({ registrations: renewed }))).toBeInstanceOf(
    TaxProfileEntity,
  )
  const rewritten = [{ ...supplier.registrations[0]!, effective_on: "2024-01-01" }]
  expect(TaxProfileEntity.change(previous, next({ registrations: rewritten }))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_tax_profile_transition",
  })
  expect(TaxProfileEntity.change(previous, next({ registrations: [] }))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_tax_profile_transition",
  })
  const closed = saved({ ...supplier, registrations: ended, taxable: "exempt" })
  const moved = [{ ...ended[0]!, expires_on: "2027-05-01" }]
  expect(
    TaxProfileEntity.change(closed, next({ registrations: moved, taxable: "exempt" })),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_tax_profile_transition" })
  expect(
    TaxProfileEntity.change(
      previous,
      next({ registrations: rewritten, change: { type: "corrected" } }),
    ),
  ).toBeInstanceOf(TaxProfileEntity)
})

test("相手は変えられず、取消は内容を変えずに足し、取り消した後は版を足せない", () => {
  const previous = saved(supplier)
  const other = { ...supplier.subject, counterparty_id: crypto.randomUUID() }
  expect(
    TaxProfileEntity.change(previous, next({ subject: other, change: { type: "corrected" } })),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_tax_profile_transition" })
  expect(
    TaxProfileEntity.change(previous, next({ subject: { type: "self" }, confirmation: null })),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_tax_profile_transition" })
  const voided = next({ status: "voided", change: { type: "voided" }, reason: "Mistake" })
  expect(TaxProfileEntity.change(previous, { ...voided, name: "Other" })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_tax_profile_transition",
  })
  const entity = TaxProfileEntity.change(previous, voided)
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.checksCounterparty).toBe(false)
  expect(
    TaxProfileEntity.change(entity.toSnapshot(), next({ expected_revision: 2 })),
  ).toMatchObject({ constructor: ConflictError, code: "tax_profile_voided" })
  expect(TaxProfileEntity.change(previous, next({ expected_revision: 2 }))).toMatchObject({
    constructor: ConflictError,
    code: "tax_profile_revision_conflict",
  })
})

test("一つの版の中で、登録の期間の順と、課税事業者か、自社と取引先の項目をそろえる", () => {
  const valid = (overrides: Partial<TaxProfileChangeValue>) =>
    TaxProfileChangeValue.schema.safeParse({ ...supplier, ...overrides }).success
  expect(valid({})).toBe(true)
  expect(valid({ taxable: "exempt" })).toBe(false)
  expect(valid({ taxable: "unknown", registrations: [] })).toBe(true)
  expect(valid({ invoice_rounding: "floor" })).toBe(false)
  expect(valid({ confirmation: null })).toBe(false)
  expect(valid({ ...self, taxable: "unknown", registrations: [] })).toBe(false)
  expect(valid({ ...self, taxable: "exempt", registrations: [], invoice_rounding: null })).toBe(
    true,
  )
  expect(
    valid({ registrations: [{ number: "T123", effective_on: "2023-10-01", expires_on: null }] }),
  ).toBe(false)
  expect(
    valid({
      registrations: [{ number: "1234567890123T", effective_on: "2023-10-01", expires_on: null }],
    }),
  ).toBe(false)
  expect(
    valid({
      registrations: [
        { number: "T1234567890123", effective_on: "2023-10-01", expires_on: "2023-10-01" },
      ],
    }),
  ).toBe(false)
  const first = { number: "T1234567890123", effective_on: "2023-10-01", expires_on: "2025-01-01" }
  const second = { number: "T1234567890123", effective_on: "2024-12-31", expires_on: null }
  expect(valid({ registrations: [first, second] })).toBe(false)
  expect(valid({ registrations: [first, { ...second, effective_on: "2025-01-01" }] })).toBe(true)
  expect(valid({ registrations: [{ ...first, expires_on: null }, second] })).toBe(false)
  expect(valid({ status: "voided" })).toBe(false)
  expect(valid({ change: { type: "voided" } })).toBe(false)
})

test("登録は効力を生じた日から、効力を失う日の前日まで有効にする", () => {
  const periods = [
    { number: "T1234567890123", effective_on: "2023-10-01", expires_on: "2025-01-01" },
    { number: "T9876543210987", effective_on: "2025-06-01", expires_on: null },
  ]
  expect(new RegistrationOnService().registrationOn(periods, "2023-09-30")).toBeNull()
  expect(new RegistrationOnService().registrationOn(periods, "2023-10-01")?.number).toBe(
    "T1234567890123",
  )
  expect(new RegistrationOnService().registrationOn(periods, "2024-12-31")?.number).toBe(
    "T1234567890123",
  )
  expect(new RegistrationOnService().registrationOn(periods, "2025-01-01")).toBeNull()
  expect(new RegistrationOnService().registrationOn(periods, "2025-05-31")).toBeNull()
  expect(new RegistrationOnService().registrationOn(periods, "2025-06-01")?.number).toBe(
    "T9876543210987",
  )
  expect(new RegistrationOnService().registrationOn(periods, "2099-12-31")?.number).toBe(
    "T9876543210987",
  )
  expect(new RegistrationOnService().registrationOn([], "2025-06-01")).toBeNull()
})
