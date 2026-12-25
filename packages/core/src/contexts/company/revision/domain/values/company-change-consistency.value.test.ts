import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyChangeConsistencyValue } from "@open-base/core/company/revision/domain/values/company-change-consistency.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyLedgerVersionValue } from "@open-base/core/company/revision/domain/values/company-ledger-version.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { expect, test } from "vitest"

const root = "0190005f-0000-7000-8000-000000000001"
const team = "0190005f-0000-7000-8000-000000000002"
const employeeA = "b4b9edaa-1e08-46d5-b0bc-0000000000a1"
const employeeB = "b4b9edaa-1e08-46d5-b0bc-0000000000b1"
const employmentA = "4b97a400-e084-4aa7-9ec9-0000000000a1"
const employmentB = "4b97a400-e084-4aa7-9ec9-0000000000b1"

function record(
  type: CompanyResourceDraft["type"],
  id: string,
  attributes: CompanyResourceDraft["attributes"],
  period: Readonly<{
    from?: string
    to?: string
    revision?: number
    state?: "active" | "void"
  }> = {},
): CompanyResourceDraft {
  return {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type,
    id,
    revision: period.revision ?? 1,
    state: period.state ?? "active",
    effectiveFrom: CalendarDateValue.restore(period.from ?? "2030-01-01"),
    effectiveTo: period.to === undefined ? null : CalendarDateValue.restore(period.to),
    attributes,
  }
}

const unit = (id: string, parent: string | null, period?: Parameters<typeof record>[3]) =>
  record(
    "organization-unit",
    `period:${id}`,
    {
      organizationUnitId: id,
      code: `CODE-${id.at(-1)}`,
      officialName: "Example Unit",
      kind: parent === null ? "COMPANY" : "DEPARTMENT",
      parentOrganizationUnitId: parent,
    },
    period,
  )

const employment = (id: string, employeeId: string, period?: Parameters<typeof record>[3]) =>
  record("employment", id, { employeeId, status: "ACTIVE", employmentType: "FULL_TIME" }, period)

const assignment = (
  id: string,
  employeeId: string,
  employmentId: string,
  period?: Parameters<typeof record>[3],
) =>
  record(
    "assignment",
    id,
    { employeeId, employmentId, organizationUnitId: root, assignmentType: "PRIMARY" },
    period,
  )

const reporting = (
  id: string,
  employeeId: string,
  managerEmployeeId: string,
  period?: Parameters<typeof record>[3],
) =>
  record(
    "reporting-relation",
    id,
    { employeeId, managerEmployeeId, organizationUnitId: root },
    period,
  )

const company = [
  unit(root, null),
  record("person", "person:a", { officialName: "Person A" }),
  record("person", "person:b", { officialName: "Person B" }),
  record("employee", employeeA, { personId: "person:a", employeeCode: "A" }),
  record("employee", employeeB, { personId: "person:b", employeeCode: "B" }),
  employment(employmentA, employeeA),
  employment(employmentB, employeeB),
]

function refusal(
  stored: ReadonlyArray<CompanyResourceDraft>,
  resources: ReadonlyArray<CompanyResourceDraft>,
  corrections: ReadonlyArray<CompanyResourceCorrection> = [],
): string | null {
  const change = CompanyChangeValue.createHistoryBatch({
    commandId: "command:1",
    expectedRevision: 1,
    actorAccountId: "5b3d7ccc-33e7-4afb-935e-d89535c31674",
    reason: "Confirm company records",
    recordedAt: 0,
    resources,
    corrections,
  })

  if (change instanceof Error) {
    throw change
  }

  return (
    new CompanyChangeConsistencyValue({
      change,
      versions: stored.map((version) => new CompanyLedgerVersionValue(version)),
      corrections: [],
    }).violation?.code ?? null
  )
}

test("参照先が記録の全ての期間にあれば受け付け、無いか途中で終わるなら断る", () => {
  expect(refusal(company, [assignment("assignment:a", employeeA, employmentA)])).toBeNull()
  expect(
    refusal(
      company.filter((item) => item.id !== employmentA),
      [assignment("assignment:a", employeeA, employmentA)],
    ),
  ).toBe("reference_not_covered")
  expect(
    refusal(
      [...company, employment(employmentA, employeeA, { revision: 2, to: "2030-06-01" })],
      [assignment("assignment:a", employeeA, employmentA)],
    ),
  ).toBe("reference_not_covered")
})

test("続いた二つの期間は一つの参照先として扱い、間が空けば断る", () => {
  const next = (from: string) => [
    ...company.slice(1),
    unit(root, null, { to: "2030-06-01" }),
    { ...unit(root, null, { from }), id: "period:next" },
  ]

  expect(
    refusal(next("2030-06-01"), [assignment("assignment:a", employeeA, employmentA)]),
  ).toBeNull()
  expect(refusal(next("2030-06-02"), [assignment("assignment:a", employeeA, employmentA)])).toBe(
    "reference_not_covered",
  )
})

test("ほかの従業員の雇用では、配属の期間を覆えない", () => {
  expect(refusal(company, [assignment("assignment:a", employeeA, employmentB)])).toBe(
    "reference_not_covered",
  )
})

test("参照先を縮める変更は、それを指す記録を同じ変更で終えたときだけ受け付ける", () => {
  const stored = [...company, assignment("assignment:a", employeeA, employmentA)]
  const ended = employment(employmentA, employeeA, { revision: 2, to: "2030-06-01" })

  expect(refusal(stored, [ended])).toBe("reference_not_covered")
  expect(
    refusal(stored, [
      ended,
      assignment("assignment:a", employeeA, employmentA, { revision: 2, to: "2030-06-01" }),
    ]),
  ).toBeNull()
})

test("前からある食い違いは断らず、広げる変更は断る", () => {
  const orphan = assignment("assignment:a", employeeA, "employment:missing", { to: "2030-06-01" })
  const attributes = { ...orphan.attributes, positionTitle: "Lead" }

  expect(refusal([...company, orphan], [{ ...orphan, revision: 2, attributes }])).toBeNull()
  expect(refusal([...company, orphan], [{ ...orphan, revision: 2, effectiveTo: null }])).toBe(
    "reference_not_covered",
  )
})

test("同じ日に二つの主務や雇用を置けず、続けては置ける", () => {
  const stored = [
    ...company,
    unit(team, root),
    assignment("assignment:a", employeeA, employmentA, { to: "2030-06-01" }),
  ]
  const next = (from: string) => {
    const draft = assignment("assignment:next", employeeA, employmentA, { from })

    return { ...draft, attributes: { ...draft.attributes, organizationUnitId: team } }
  }

  expect(refusal(stored, [next("2030-05-31")])).toBe("period_overlap")
  expect(refusal(stored, [next("2030-06-01")])).toBeNull()
  expect(refusal(company, [employment("4b97a400-e084-4aa7-9ec9-0000000000a2", employeeA)])).toBe(
    "period_overlap",
  )
})

test("上長と親の部署をたどって自分へ戻る変更を断る", () => {
  expect(
    refusal(
      [...company, reporting("reporting:a", employeeA, employeeB, { to: "2030-06-01" })],
      [reporting("reporting:b", employeeB, employeeA)],
    ),
  ).toBe("hierarchy_cycle")
  expect(
    refusal(
      [...company, reporting("reporting:a", employeeA, employeeB, { to: "2030-06-01" })],
      [reporting("reporting:b", employeeB, employeeA, { from: "2030-06-01" })],
    ),
  ).toBeNull()

  const other = "0190005f-0000-7000-8000-000000000003"

  expect(
    refusal(
      [...company, unit(team, root), unit(other, team)],
      [unit(team, other, { revision: 2 })],
    ),
  ).toBe("hierarchy_cycle")
})

test("人物、従業員、雇用は、指す記録が終わっていても先に取り消すまで取り消せない", () => {
  const ended = assignment("assignment:a", employeeA, employmentA, { to: "2030-03-01" })
  const relation = reporting("reporting:a", employeeA, employeeB, { to: "2030-03-01" })
  const cancel = (item: CompanyResourceDraft): CompanyResourceDraft => ({
    ...item,
    revision: 2,
    state: "void",
  })
  const closed = employment(employmentA, employeeA, { from: "2030-06-01" })
  const early = employment(employmentA, employeeA, { from: "2029-01-01" })
  const person = record("person", "person:a", { officialName: "Person A" }, { from: "2030-06-01" })

  expect(refusal([...company, ended], [cancel(closed)])).toBe("reference_not_covered")
  // 始まる前の日付で取り消しても、期間は残る。取り消した印だけが付くのを防ぐ。
  expect(refusal([...company, ended], [cancel(early)])).toBe("reference_not_covered")
  expect(refusal([...company, ended], [cancel(closed), cancel(ended)])).toBeNull()
  expect(refusal([...company, relation, cancel(closed)], [cancel(person)])).toBe(
    "reference_not_covered",
  )

  const withdrawn = [...company, cancel(closed)]

  expect(refusal(withdrawn, [ended])).toBe("reference_not_covered")
  expect(refusal([...withdrawn, ended], [cancel(ended)])).toBeNull()
  // 前からある食い違いは、ほかの変更を止めない。
  expect(refusal([...withdrawn, ended], [{ ...ended, revision: 2 }])).toBeNull()
})

test("所属に覆われていた上長の関係は、所属の外へ残せない", () => {
  const relation = reporting("reporting:a", employeeA, employeeB, { to: "2030-06-01" })
  const stored = [
    ...company,
    assignment("assignment:a", employeeA, employmentA, { to: "2030-06-01" }),
    relation,
  ]

  expect(refusal(stored, [{ ...relation, revision: 2, effectiveTo: null }])).toBe(
    "reference_not_covered",
  )
  expect(refusal(company, [relation])).toBeNull()
})

test("終わった雇用は、雇用主が後で閉じていてもよい", () => {
  const employer = record(
    "legal-entity",
    "legal-entity:a",
    { officialName: "Example", jurisdictionCountryCode: "JP", kind: "corporation" },
    { to: "2030-06-01" },
  )
  const attributes = {
    employeeId: employeeA,
    employmentType: "FULL_TIME",
    employerLegalEntityId: employer.id,
  }
  const working = (to?: string) =>
    record("employment", employmentA, { ...attributes, status: "ACTIVE" }, { revision: 2, to })

  expect(refusal([...company, employer], [working()])).toBe("employer_not_covered")
  expect(
    refusal(
      [...company, employer],
      [
        working(),
        record(
          "employment",
          employmentA,
          { ...attributes, status: "TERMINATED" },
          { revision: 3, from: "2030-06-01" },
        ),
      ],
    ),
  ).toBeNull()
})

test("記録の持ち主と、一対一の対応を変えられない", () => {
  const link = (id: string, accountId: string, employeeId: string, revision = 1) =>
    record("account-employee-link", id, { accountId, employeeId }, { revision })
  const accountA = "26c690b3-a723-4977-b299-000000000001"
  const accountB = "26c690b3-a723-4977-b299-000000000002"
  const stored = [...company, link("link:a", accountA, employeeA)]

  expect(refusal(stored, [link("link:a", accountA, employeeB, 2)])).toBe("owner_changed")
  expect(refusal(stored, [link("link:b", accountA, employeeB)])).toBe("account_link_in_use")
  expect(refusal(stored, [link("link:b", accountB, employeeA)])).toBe("account_link_in_use")
  expect(refusal(stored, [link("link:b", accountB, employeeB)])).toBeNull()
})

test("人の記録より前からの役員の任期を書け、退任は訂正でだけ取り消せる", () => {
  const officer = (
    revision: number,
    from: string,
    endedOn: string | null,
  ): CompanyResourceDraft => ({
    ...record(
      "officer",
      "officer:a",
      {
        kind: "director",
        outside: false,
        holderType: "person",
        personId: "person:a",
        employeeId: null,
        corporateName: null,
        corporateNumber: null,
        appointedOn: from,
        appointmentResolutionId: null,
        scheduledEndOn: null,
        endedOn,
        endReason: endedOn === null ? null : "resigned",
        endResolutionId: null,
      },
      { from, revision },
    ),
    effectiveTo: endedOn === null ? null : CalendarDateValue.restore("2030-07-01"),
  })
  const ended = officer(2, "2020-01-01", "2030-06-30")

  expect(refusal(company, [officer(1, "2020-01-01", null)])).toBeNull()
  expect(refusal([...company, ended], [officer(3, "2020-01-01", null)])).toBe(
    "invalid_officer_term",
  )
  expect(
    refusal(
      [...company, ended],
      [officer(3, "2020-01-01", null)],
      [{ type: "officer", id: "officer:a", revision: 3, correctsRevision: 2 }],
    ),
  ).toBeNull()
})
