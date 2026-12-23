import { omitKeys } from "@open-base/core/lib/utils"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ContractTransitionService } from "@open-base/core/commerce/contract/domain/services/contract-transition.service"
import { expect, test } from "vitest"
import { ContractEntity } from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import { ContractChangeValue } from "@open-base/core/commerce/contract/domain/values/contract-change.value"
import { ZodError } from "zod"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const document = {
  attachment_id: crypto.randomUUID(),
  sha256: "a".repeat(64),
  file_name: "contract.pdf",
  content_type: "application/pdf",
  byte_size: 100,
}
type Fields = ConstructorParameters<typeof ContractChangeValue>[0]

const concluded: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Maintenance",
  reference: "C-001",
  counterparty_id: crypto.randomUUID(),
  counterparty_revision: 1,
  counterparty_name: "Example Customer",
  counterparty_role: "customer",
  kind: "quasi_mandate",
  consumer: false,
  formation: "electronic",
  concluded_on: "2026-03-20",
  starts_on: "2026-04-01",
  ends_on: "2027-03-31",
  renewal: { type: "automatic", term_months: 12, notice_days: 30 },
  termination_notice_days: 60,
  pricing: { method: "recurring", currency: "JPY", amount_minor: 50000, interval: "monthly" },
  pricing_note: null,
  obligations: [{ party: "self", description: "Monthly report", due_on: null }],
  terms: "Monthly maintenance",
  documents: [document],
  status: "active",
  termination: null,
  change: { type: "concluded" },
  reason: "Signed",
}

/** 直前の版に次の版を足した結果。直前の版が無ければ締結する。 */
function change(previous: ContractEntity | null, fields: Fields) {
  const command = new ContractChangeValue(fields)
  return previous ? previous.change(command) : ContractEntity.open(command)
}

function apply(previous: ContractEntity | null, fields: Fields) {
  const result = change(previous, fields)
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

/** 次の版を足し、取引先の台帳に照合する範囲を返す。 */
function checkOf(previous: ContractEntity | null, fields: Fields) {
  return new ContractTransitionService().counterpartyCheck(
    previous?.version ?? null,
    apply(previous, fields).version,
  )
}

test("締結は最初の版だけで、更新の申し出の期限を判断の日にする", () => {
  const contract = apply(null, concluded)
  expect(contract.version.deadlineOn).toBe("2027-03-01")
  expect(contract.addedDocuments).toEqual([document])
  expect(checkOf(null, concluded)).toBe("active")
  expectFailure(
    change(null, { ...concluded, expected_revision: 1 }),
    ConflictError,
    "contract_revision_conflict",
  )
  expectFailure(
    change(contract, {
      ...concluded,
      expected_revision: 1,
      reason: "Again",
    }),
    ConflictError,
    "invalid_contract_transition",
  )
  expect(
    apply(null, { ...concluded, renewal: { type: "none" }, ends_on: "2026-09-30" }).version
      .deadlineOn,
  ).toBe("2026-09-30")
  expect(
    apply(null, { ...concluded, renewal: { type: "none" }, ends_on: null }).version.deadlineOn,
  ).toBeNull()
})

test("一つの版の中の矛盾を拒否する", () => {
  for (const invalid of [
    { ends_on: "2026-03-31" },
    { ends_on: null },
    { status: "terminated" },
    { documents: [document, document] },
    {
      termination: { notified_on: "2026-05-01", terminated_on: "2026-06-30", initiated_by: "self" },
    },
  ]) {
    expect(
      () => new ContractChangeValue({ ...concluded, ...invalid } as ContractChangeValue),
    ).toThrow(ZodError)
  }
})

test("変更は効力の日と内容の差を求め、開始日と相手を変えない", () => {
  const first = apply(null, concluded)
  const amended = {
    ...concluded,
    expected_revision: 1,
    pricing: { ...concluded.pricing, amount_minor: 60000 },
    change: { type: "amended", agreed_on: "2026-08-01", effective_on: "2026-09-01" },
    reason: "Price revision",
  } as const
  const next = apply(first, amended)
  expect(next.addedDocuments).toEqual([])
  expect(checkOf(first, amended)).toBe("active")
  for (const invalid of [
    { starts_on: "2026-05-01" },
    { pricing: concluded.pricing },
    { change: { ...amended.change, effective_on: "2026-01-01" } },
    { counterparty_id: crypto.randomUUID() },
    { documents: [] },
  ]) {
    expectFailure(
      change(first, { ...amended, ...invalid }),
      ConflictError,
      "invalid_contract_transition",
    )
  }
  expectFailure(
    change(first, { ...amended, expected_revision: 2 }),
    ConflictError,
    "contract_revision_conflict",
  )
})

test("更新は前の期間の翌日から始め、期間のほかは変えない", () => {
  const first = apply(null, concluded)
  const renewed = {
    ...concluded,
    expected_revision: 1,
    starts_on: "2027-04-01",
    ends_on: "2028-03-31",
    change: { type: "renewed", decided_on: "2027-02-20" },
    reason: "Not objected",
  } as const
  expect(apply(first, renewed).version.deadlineOn).toBe("2028-03-01")
  expectFailure(
    change(first, { ...renewed, starts_on: "2027-04-02" }),
    ConflictError,
    "invalid_contract_transition",
  )
  expectFailure(
    change(first, { ...renewed, terms: "Other" }),
    ConflictError,
    "invalid_contract_transition",
  )
  const fixed = apply(null, { ...concluded, renewal: { type: "none" } })
  expectFailure(
    change(fixed, { ...renewed, renewal: { type: "none" } }),
    ConflictError,
    "invalid_contract_transition",
  )
})

test("解約は期間の中の日で記録し、取消の後は版を足せない", () => {
  const first = apply(null, concluded)
  const termination = {
    notified_on: "2026-08-01",
    terminated_on: "2026-09-30",
    initiated_by: "counterparty",
  } as const
  const terminated = {
    ...concluded,
    expected_revision: 1,
    status: "terminated",
    termination,
    change: { type: "terminated" },
    reason: "Notice received",
  } as const
  const ended = apply(first, terminated)
  expect(ended.version.deadlineOn).toBeNull()
  expect(checkOf(first, terminated)).toBe("none")
  for (const on of ["2026-03-31", "2027-04-01"]) {
    expectFailure(
      change(first, {
        ...terminated,
        termination: { ...termination, terminated_on: on, notified_on: "2026-01-01" },
      }),
      ConflictError,
      "invalid_contract_transition",
    )
  }
  expectFailure(
    change(ended, {
      ...concluded,
      expected_revision: 2,
      change: { type: "amended", agreed_on: "2026-10-01", effective_on: "2026-10-01" },
    }),
    ConflictError,
    "invalid_contract_transition",
  )
  const correction = {
    ...terminated,
    expected_revision: 2,
    termination: { ...termination, notified_on: "2026-07-31" },
    change: { type: "corrected" },
    reason: "Notice date",
  } as const
  const corrected = apply(ended, correction)
  expect(checkOf(ended, correction)).toBe("none")
  const voided = apply(corrected, {
    ...omitKeys(corrected.version, []),
    expected_revision: 3,
    status: "voided",
    change: { type: "voided" },
    reason: "Registered by mistake",
  })
  expectFailure(
    change(voided, {
      ...concluded,
      expected_revision: 4,
      change: { type: "corrected" },
      reason: "Retry",
    }),
    ConflictError,
    "contract_voided",
  )
})

test("訂正は内容の差を求め、取引先の版を直すときだけ版を照合する", () => {
  const first = apply(null, concluded)
  const corrected = {
    ...concluded,
    expected_revision: 1,
    change: { type: "corrected" },
    reason: "Typo",
  } as const
  expectFailure(change(first, corrected), ConflictError, "invalid_contract_transition")
  expect(checkOf(first, { ...corrected, reference: "C-002" })).toBe("none")
  expect(
    checkOf(first, { ...corrected, counterparty_revision: 2, counterparty_name: "Renamed" }),
  ).toBe("version")
  const annex = { ...document, attachment_id: crypto.randomUUID() }
  const attached = apply(first, {
    ...corrected,
    reference: "C-002",
    documents: [document, annex],
  })
  expect(attached.addedDocuments).toEqual([annex])
})
