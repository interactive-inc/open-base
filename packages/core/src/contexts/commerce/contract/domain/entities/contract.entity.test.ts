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
  owner_employee_id: null,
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

/** 締結前の版。条件は原本に書いてある。 */
const draft: Fields = {
  ...concluded,
  concluded_on: null,
  terms: null,
  status: "draft",
  change: { type: "drafted" },
  reason: "Under review",
}

/** 直前の版に次の版を足した結果。直前の版が無ければ最初の版にする。 */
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

test("初めから締結した契約は二度締結できず、更新の申し出の期限を判断の日にする", () => {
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
    { concluded_on: null },
    { terms: null, documents: [] },
    { status: "draft" },
    { change: { type: "drafted" } },
    {
      termination: { notified_on: "2026-05-01", terminated_on: "2026-06-30", initiated_by: "self" },
    },
  ]) {
    expect(
      () => new ContractChangeValue({ ...concluded, ...invalid } as ContractChangeValue),
    ).toThrow(ZodError)
  }
  for (const invalid of [
    { concluded_on: "2026-03-20" },
    { documents: [] },
    { status: "active" },
    {
      termination: { notified_on: "2026-05-01", terminated_on: "2026-06-30", initiated_by: "self" },
    },
  ]) {
    expect(() => new ContractChangeValue({ ...draft, ...invalid } as ContractChangeValue)).toThrow(
      ZodError,
    )
  }
})

test("締結前の版は相手のほかを何度でも直せ、締結か取消で終わり、締結した契約は締結前に戻せない", () => {
  const first = apply(null, draft)
  expect(first.version.deadlineOn).toBeNull()
  expect(checkOf(null, draft)).toBe("active")
  const review = { ...document, attachment_id: crypto.randomUUID() }
  const revised: Fields = {
    ...draft,
    expected_revision: 1,
    name: "Maintenance and support",
    kind: "contracting",
    starts_on: "2026-05-01",
    ends_on: null,
    renewal: { type: "none" },
    pricing: { method: "none" },
    documents: [document, review],
  }
  const second = apply(first, revised)
  expect(second.addedDocuments).toEqual([review])
  expect(checkOf(first, revised)).toBe("active")
  const skipping: Partial<Fields>[] = [
    { counterparty_id: crypto.randomUUID() },
    { documents: [review] },
    {
      ...concluded,
      change: { type: "amended", agreed_on: "2026-08-01", effective_on: "2026-09-01" },
    },
    { ...concluded, change: { type: "renewed", decided_on: "2027-02-20" } },
    { ...concluded, change: { type: "corrected" } },
  ]
  for (const invalid of skipping) {
    expectFailure(
      change(first, { ...revised, ...invalid, expected_revision: 1 }),
      ConflictError,
      "invalid_contract_transition",
    )
  }

  const signed: Fields = { ...concluded, expected_revision: 2, documents: [document, review] }
  const contract = apply(second, signed)
  expect(contract.version.deadlineOn).toBe("2027-03-01")
  expect(checkOf(second, signed)).toBe("active")
  for (const again of [signed, { ...draft, documents: signed.documents }]) {
    expectFailure(
      change(contract, { ...again, expected_revision: 3 }),
      ConflictError,
      "invalid_contract_transition",
    )
  }

  const abandoned: Fields = {
    ...revised,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided" },
    reason: "Not agreed",
  }
  expect(checkOf(second, abandoned)).toBe("none")
  expectFailure(
    change(second, { ...abandoned, name: "Other" }),
    ConflictError,
    "invalid_contract_transition",
  )
  expectFailure(
    change(apply(second, abandoned), { ...signed, expected_revision: 3 }),
    ConflictError,
    "contract_voided",
  )
})

test("担当の従業員はどの版でも替えられ、担当だけを替えるときは訂正にする", () => {
  const first = apply(null, concluded)
  const renewed: Fields = {
    ...concluded,
    expected_revision: 1,
    owner_employee_id: "employee-1",
    starts_on: "2027-04-01",
    ends_on: "2028-03-31",
    change: { type: "renewed", decided_on: "2027-02-20" },
    reason: "Not objected",
  }
  const second = apply(first, renewed)
  expect(second.version.changesOwner(first.version)).toBe(true)
  const reassigned: Fields = {
    ...renewed,
    expected_revision: 2,
    owner_employee_id: "employee-2",
    change: { type: "corrected" },
    reason: "Transferred",
  }
  const third = apply(second, reassigned)
  expect(checkOf(second, reassigned)).toBe("none")
  const kept = apply(third, { ...reassigned, expected_revision: 3, reference: "C-002" })
  expect(kept.version.changesOwner(third.version)).toBe(false)
  const cleared = apply(third, { ...reassigned, expected_revision: 3, owner_employee_id: null })
  expect(cleared.version.changesOwner(third.version)).toBe(false)
  expectFailure(
    change(third, {
      ...reassigned,
      expected_revision: 3,
      owner_employee_id: "employee-1",
      change: { type: "amended", agreed_on: "2027-05-01", effective_on: "2027-05-01" },
    }),
    ConflictError,
    "invalid_contract_transition",
  )
})

test("条件の文は、原本があれば、締結した後も外せる", () => {
  const signed = apply(null, { ...concluded, terms: null })
  expect(signed.version.terms).toBeNull()
  const first = apply(null, concluded)
  const cleared = { ...concluded, terms: null, expected_revision: 1 }
  expect(apply(first, { ...cleared, change: { type: "corrected" } }).version.terms).toBeNull()
  // 条件の文を持つ版と原本だけの版は、違う内容として扱う。
  expectFailure(
    change(first, {
      ...cleared,
      status: "terminated",
      termination: { notified_on: "2026-08-01", terminated_on: "2026-09-30", initiated_by: "self" },
      change: { type: "terminated" },
    }),
    ConflictError,
    "invalid_contract_transition",
  )
})

test("相手の担当はどの版でも替えられ、省いた版は引き継ぎ、担当だけを替えるときは訂正にする", () => {
  const person = crypto.randomUUID()
  const first = apply(null, { ...concluded, counterparty_person_id: person })
  const correction: Fields = {
    ...concluded,
    expected_revision: 1,
    change: { type: "corrected" },
    reason: "Contact changed",
  }
  for (const same of [undefined, person]) {
    expectFailure(
      change(first, { ...correction, counterparty_person_id: same }),
      ConflictError,
      "invalid_contract_transition",
    )
  }
  const cleared = apply(first, { ...correction, counterparty_person_id: null })
  expect(cleared.version.counterparty_person_id).toBeNull()
  const renewed: Fields = {
    ...concluded,
    expected_revision: 1,
    starts_on: "2027-04-01",
    ends_on: "2028-03-31",
    change: { type: "renewed", decided_on: "2027-03-02" },
    reason: "Not objected",
  }
  const kept = apply(first, renewed)
  expect(kept.version.counterparty_person_id).toBe(person)
  expect(kept.isRecordOf(new ContractChangeValue(renewed))).toBe(true)
  expect(
    kept.isRecordOf(new ContractChangeValue({ ...renewed, counterparty_person_id: null })),
  ).toBe(false)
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
  // 解約した契約は、変更も更新もできず、もう一度解約もできない。解約の日の誤りは訂正で直す。
  const refused: Partial<Fields>[] = [
    {
      name: "Extended maintenance",
      change: { type: "amended", agreed_on: "2026-10-01", effective_on: "2026-10-01" },
    },
    {
      starts_on: "2027-04-01",
      ends_on: "2028-03-31",
      change: { type: "renewed", decided_on: "2027-03-01" },
    },
    { ...terminated, termination: { ...termination, terminated_on: "2026-10-31" } },
  ]
  for (const invalid of refused) {
    expectFailure(
      change(ended, { ...concluded, ...invalid, expected_revision: 2 }),
      ConflictError,
      "invalid_contract_transition",
    )
  }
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
})

test("締結した後に届いた原本は、訂正で原本だけを足せ、外すことも差し替えることもできない", () => {
  const late = { ...document, attachment_id: crypto.randomUUID() }
  const attached: Fields = {
    ...concluded,
    expected_revision: 1,
    documents: [document, late],
    change: { type: "corrected" },
    reason: "Countersigned copy received",
  }
  const first = apply(null, concluded)
  expect(apply(first, attached).addedDocuments).toEqual([late])
  expect(checkOf(first, attached)).toBe("none")
  const refused: Partial<Fields>[] = [
    { documents: [] },
    { documents: [late] },
    { documents: [late, document] },
    { change: { type: "amended", agreed_on: "2026-05-01", effective_on: "2026-05-01" } },
  ]
  for (const invalid of refused) {
    expectFailure(
      change(first, { ...attached, ...invalid }),
      ConflictError,
      "invalid_contract_transition",
    )
  }
  const terminated: Fields = {
    ...concluded,
    expected_revision: 1,
    status: "terminated",
    termination: { notified_on: "2026-08-01", terminated_on: "2026-09-30", initiated_by: "self" },
    change: { type: "terminated" },
    reason: "Notice sent",
  }
  const ended: Fields = {
    ...terminated,
    expected_revision: 2,
    documents: [document, late],
    change: { type: "corrected" },
  }
  expect(apply(apply(first, terminated), ended).addedDocuments).toEqual([late])
})
