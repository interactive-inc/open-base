import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"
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
const concluded: ContractChangeValue = {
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

function apply(previous: ContractChangeValue | null, command: ContractChangeValue) {
  const result = ContractEntity.change(previous, command)
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

test("締結は最初の版だけで、更新の申し出の期限を判断の日にする", () => {
  const contract = apply(null, concluded)
  expect(contract.deadlineOn).toBe("2027-03-01")
  expect(contract.addedDocuments).toEqual([document])
  expect(contract.counterpartyCheck).toBe("active")
  expectFailure(
    ContractEntity.change(null, { ...concluded, expected_revision: 1 }),
    ConflictError,
    "contract_revision_conflict",
  )
  expectFailure(
    ContractEntity.change(ContractRepository.revisionOf(contract), {
      ...concluded,
      expected_revision: 1,
      reason: "Again",
    }),
    ConflictError,
    "invalid_contract_transition",
  )
  expect(
    apply(null, { ...concluded, renewal: { type: "none" }, ends_on: "2026-09-30" }).deadlineOn,
  ).toBe("2026-09-30")
  expect(
    apply(null, { ...concluded, renewal: { type: "none" }, ends_on: null }).deadlineOn,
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
  const first = ContractRepository.revisionOf(apply(null, concluded))
  const amended = {
    ...concluded,
    expected_revision: 1,
    pricing: { ...concluded.pricing, amount_minor: 60000 },
    change: { type: "amended", agreed_on: "2026-08-01", effective_on: "2026-09-01" },
    reason: "Price revision",
  } as const
  const next = apply(first, amended)
  expect(next.addedDocuments).toEqual([])
  expect(next.counterpartyCheck).toBe("active")
  for (const invalid of [
    { starts_on: "2026-05-01" },
    { pricing: concluded.pricing },
    { change: { ...amended.change, effective_on: "2026-01-01" } },
    { counterparty_id: crypto.randomUUID() },
    { documents: [] },
  ]) {
    expectFailure(
      ContractEntity.change(first, { ...amended, ...invalid }),
      ConflictError,
      "invalid_contract_transition",
    )
  }
  expectFailure(
    ContractEntity.change(first, { ...amended, expected_revision: 2 }),
    ConflictError,
    "contract_revision_conflict",
  )
})

test("更新は前の期間の翌日から始め、期間のほかは変えない", () => {
  const first = ContractRepository.revisionOf(apply(null, concluded))
  const renewed = {
    ...concluded,
    expected_revision: 1,
    starts_on: "2027-04-01",
    ends_on: "2028-03-31",
    change: { type: "renewed", decided_on: "2027-02-20" },
    reason: "Not objected",
  } as const
  expect(apply(first, renewed).deadlineOn).toBe("2028-03-01")
  expectFailure(
    ContractEntity.change(first, { ...renewed, starts_on: "2027-04-02" }),
    ConflictError,
    "invalid_contract_transition",
  )
  expectFailure(
    ContractEntity.change(first, { ...renewed, terms: "Other" }),
    ConflictError,
    "invalid_contract_transition",
  )
  const fixed = ContractRepository.revisionOf(
    apply(null, { ...concluded, renewal: { type: "none" } }),
  )
  expectFailure(
    ContractEntity.change(fixed, { ...renewed, renewal: { type: "none" } }),
    ConflictError,
    "invalid_contract_transition",
  )
})

test("解約は期間の中の日で記録し、取消の後は版を足せない", () => {
  const first = ContractRepository.revisionOf(apply(null, concluded))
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
  expect(ended.deadlineOn).toBeNull()
  expect(ended.counterpartyCheck).toBe("none")
  for (const on of ["2026-03-31", "2027-04-01"]) {
    expectFailure(
      ContractEntity.change(first, {
        ...terminated,
        termination: { ...termination, terminated_on: on, notified_on: "2026-01-01" },
      }),
      ConflictError,
      "invalid_contract_transition",
    )
  }
  expectFailure(
    ContractEntity.change(ContractRepository.revisionOf(ended), {
      ...concluded,
      expected_revision: 2,
      change: { type: "amended", agreed_on: "2026-10-01", effective_on: "2026-10-01" },
    }),
    ConflictError,
    "invalid_contract_transition",
  )
  const corrected = apply(ContractRepository.revisionOf(ended), {
    ...terminated,
    expected_revision: 2,
    termination: { ...termination, notified_on: "2026-07-31" },
    change: { type: "corrected" },
    reason: "Notice date",
  })
  expect(corrected.counterpartyCheck).toBe("none")
  const { deadline_on: _deadline, ...stored } = ContractRepository.revisionOf(corrected)
  const voided = apply(ContractRepository.revisionOf(corrected), {
    ...stored,
    expected_revision: 3,
    status: "voided",
    change: { type: "voided" },
    reason: "Registered by mistake",
  })
  expectFailure(
    ContractEntity.change(ContractRepository.revisionOf(voided), {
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
  const first = ContractRepository.revisionOf(apply(null, concluded))
  const corrected = {
    ...concluded,
    expected_revision: 1,
    change: { type: "corrected" },
    reason: "Typo",
  } as const
  expectFailure(
    ContractEntity.change(first, corrected),
    ConflictError,
    "invalid_contract_transition",
  )
  expect(apply(first, { ...corrected, reference: "C-002" }).counterpartyCheck).toBe("none")
  expect(
    apply(first, { ...corrected, counterparty_revision: 2, counterparty_name: "Renamed" })
      .counterpartyCheck,
  ).toBe("version")
  const annex = { ...document, attachment_id: crypto.randomUUID() }
  const attached = apply(first, {
    ...corrected,
    reference: "C-002",
    documents: [document, annex],
  })
  expect(attached.addedDocuments).toEqual([annex])
})
