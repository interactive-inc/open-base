import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyOrganizationService } from "@open-base/core/company/organization/domain/services/company-organization.service"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

type Overrides = Readonly<{
  revision?: number
  state?: "active" | "void"
  from?: string
  to?: string
}>

type Draft = Readonly<{
  resources: ReadonlyArray<CompanyResourceDraft>
  corrections?: ReadonlyArray<CompanyResourceCorrection>
}>

const organizationUnitId = "0190005f-0000-7000-8000-0e0100000001"

function record(
  type: CompanyResourceDraft["type"],
  id: string,
  attributes: CompanyResourceDraft["attributes"],
  overrides: Overrides = {},
): CompanyResourceDraft {
  return {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type,
    id,
    revision: overrides.revision ?? 1,
    state: overrides.state ?? "active",
    effectiveFrom: CalendarDateValue.restore(overrides.from ?? "2025-01-01"),
    effectiveTo: overrides.to === undefined ? null : CalendarDateValue.restore(overrides.to),
    attributes,
  }
}

const employment = (name: string, overrides: Overrides = {}) =>
  record(
    "employment",
    `employment:${name}`,
    { employeeId: `employee:${name}`, status: "ACTIVE", employmentType: "FULL_TIME" },
    overrides,
  )

const office = (id: string, name: string, overrides: Overrides = {}) =>
  record(
    "office-assignment",
    id,
    {
      employeeId: `employee:${name}`,
      employmentId: `employment:${name}`,
      organizationalOfficeId: "office:lead",
    },
    overrides,
  )

const seat = (id: string, name: string, overrides: Overrides = {}) =>
  record(
    "collective-body-membership",
    id,
    {
      collectiveBodyId: "body:board",
      employeeId: `employee:${name}`,
      role: "member",
      voting: true,
    },
    overrides,
  )

const assignment = (positionTitle: string, overrides: Overrides = {}) =>
  record(
    "assignment",
    "assignment:first",
    {
      employeeId: "employee:first",
      employmentId: "employment:first",
      organizationUnitId,
      assignmentType: "PRIMARY",
      positionTitle,
    },
    overrides,
  )

const authority = (overrides: Overrides = {}) =>
  record(
    "organizational-authority",
    "authority:first",
    {
      employeeId: "employee:first",
      employmentId: "employment:first",
      scopeType: "organization-unit",
      scopeId: organizationUnitId,
      authority: "WORK_REVIEW",
    },
    overrides,
  )

const base: Draft = {
  resources: [
    record("organization-unit", "0190005f-0000-7000-8000-0e0100000002", {
      organizationUnitId,
      code: "ROOT",
      officialName: "Example Company",
      kind: "COMPANY",
      parentOrganizationUnitId: null,
    }),
    ...["first", "second"].flatMap((name) => [
      record("employee", `employee:${name}`, { personId: `person:${name}` }),
      employment(name),
    ]),
    record("position", "position:lead", { code: "LEAD", officialName: "Lead" }),
    record("organizational-office", "office:lead", {
      code: "LEAD",
      officialName: "Lead",
      positionId: "position:lead",
      organizationUnitId,
    }),
    record("collective-body", "body:board", {
      code: "BOARD",
      officialName: "Board",
      quorumType: "count",
      quorumValue: 1,
      decisionRule: "majority",
    }),
  ],
}

/** 会社の記録に、変更を一つずつ順に当てる。最後の変更の検証の結果を返し、途中の失敗は試験の誤りとして投げる。 */
function apply(...drafts: ReadonlyArray<Draft>) {
  const saved: ResourceRevisionValue[] = []
  const corrections: CompanyResourceCorrection[] = []

  for (const entry of [base, ...drafts].entries()) {
    const change = CompanyChangeValue.createHistoryBatch({
      commandId: `change:${entry[0]}`,
      expectedRevision: entry[0],
      actorAccountId: "account:administrator",
      reason: "Confirm company records",
      recordedAt: 0,
      evidenceReferences: [{ context: "system", kind: "document", id: "original", version: "1" }],
      resources: entry[1].resources,
      ...(entry[1].corrections === undefined ? {} : { corrections: entry[1].corrections }),
    })

    if (change instanceof Error) {
      throw change
    }

    const heads = new Map(saved.map((resource) => [`${resource.type}:${resource.id}`, resource]))

    const invalid = new CompanyOrganizationService().validate({
      currentResources: [...heads.values()].filter((resource) => resource.state === "active"),
      change,
      reportingHistory: saved.filter((resource) => resource.type === "reporting-relation"),
      tenureHistory: saved.filter((resource) =>
        ["assignment", "office-assignment", "collective-body-membership"].includes(resource.type),
      ),
      references: saved,
      corrections,
    })

    if (entry[0] === drafts.length) {
      return invalid?.code ?? "valid"
    }

    if (invalid !== null) {
      throw new Error(`change ${entry[0]} is invalid`)
    }

    saved.push(...change.resources)
    corrections.push(...change.corrections)
  }

  return "valid"
}

test.each([
  ["役職の就任", office],
  ["合議体の構成員", seat],
] as const)("%sは、前任が終わる日から次の人へ引き継げる", (_name, tenure) => {
  const holder = tenure === office ? "second" : "first"
  const ended = [
    { resources: [tenure("previous", "first")] },
    { resources: [tenure("previous", "first", { revision: 2, to: "2026-01-01" })] },
  ]

  expect(apply(...ended, { resources: [tenure("next", holder, { from: "2026-01-01" })] })).toBe(
    "valid",
  )
  expect(apply(...ended, { resources: [tenure("next", holder, { from: "2025-12-31" })] })).toBe(
    "invalid_organization",
  )
})

test.each([
  ["役職の就任", office],
  ["合議体の構成員", seat],
] as const)("取り消した%sの、過去の任期との重なりを断る", (_name, tenure) => {
  const holder = tenure === office ? "second" : "first"
  const voided = [
    { resources: [tenure("previous", "first")] },
    {
      resources: [tenure("previous", "first", { revision: 2, state: "void", from: "2026-01-01" })],
    },
  ]

  expect(apply(...voided, { resources: [tenure("next", holder, { from: "2025-06-01" })] })).toBe(
    "invalid_organization",
  )
  expect(apply(...voided, { resources: [tenure("next", holder, { from: "2026-01-01" })] })).toBe(
    "valid",
  )
})

test("後任が退いた日から、同じ記録で再任できる", () => {
  const history = [
    { resources: [office("first", "first", { to: "2026-01-01" })] },
    { resources: [office("second", "second", { from: "2026-01-01", to: "2026-04-01" })] },
  ]

  expect(
    apply(...history, {
      resources: [office("first", "first", { revision: 2, from: "2026-04-01" })],
    }),
  ).toBe("valid")
  expect(
    apply(...history, {
      resources: [office("first", "first", { revision: 2, from: "2026-03-31" })],
    }),
  ).toBe("invalid_organization")
})

test("一度の変更に入れた就任どうしの重なりも断る", () => {
  expect(
    apply({
      resources: [office("first", "first"), office("second", "second", { from: "2026-01-01" })],
    }),
  ).toBe("invalid_organization")
})

test("配属の役職名を変えて版が分かれても、つながった配属で決裁資格の期間を確かめる", () => {
  const history = [
    { resources: [assignment("Coordinator")] },
    { resources: [authority({ from: "2025-03-01" })] },
  ]

  expect(
    apply(...history, {
      resources: [assignment("Manager", { revision: 2, from: "2025-06-01" })],
    }),
  ).toBe("valid")
  expect(
    apply(...history, {
      resources: [assignment("Coordinator", { revision: 2, to: "2025-06-01" })],
    }),
  ).toBe("invalid_organization")
})

/** 二つ目の雇用の開始日を直す。直す前の日を取り消し、新しい日の版を足す。 */
function correctStart(correctsRevision: number, startsOn: string, correctedStartsOn: string) {
  const again = (overrides: Overrides) =>
    record(
      "employment",
      "employment:again",
      { employeeId: "employee:first", status: "ACTIVE", employmentType: "FULL_TIME" },
      overrides,
    )

  return {
    resources: [
      again({ revision: correctsRevision + 1, state: "void", from: startsOn }),
      again({ revision: correctsRevision + 2, from: correctedStartsOn }),
    ],
    corrections: [1, 2].map((offset) => ({
      type: "employment" as const,
      id: "employment:again",
      revision: correctsRevision + offset,
      correctsRevision,
    })),
  }
}

test("開始日を二回直した雇用でも、直した後の期間の就任を受け付け、外れる日を断る", () => {
  const again = (from: string) =>
    record(
      "office-assignment",
      "office:again",
      {
        employeeId: "employee:first",
        employmentId: "employment:again",
        organizationalOfficeId: "office:lead",
      },
      { from },
    )

  const first = {
    resources: [
      record(
        "employment",
        "employment:again",
        { employeeId: "employee:first", status: "ACTIVE", employmentType: "FULL_TIME" },
        { from: "2026-04-01" },
      ),
    ],
  }

  const later = correctStart(1, "2026-04-01", "2026-05-01")
  const earlier = correctStart(3, "2026-05-01", "2026-03-01")

  expect(apply(first, later, { resources: [again("2026-05-01")] })).toBe("valid")
  expect(apply(first, later, { resources: [again("2026-04-15")] })).toBe("invalid_organization")
  expect(apply(first, later, earlier, { resources: [again("2026-03-15")] })).toBe("valid")
  expect(apply(first, later, earlier, { resources: [again("2026-02-28")] })).toBe(
    "invalid_organization",
  )
})

test("開始日を直した上長関係は、直す前の期間の循環として数えない", () => {
  const relation = (id: string, manager: string, overrides: Overrides = {}) =>
    record(
      "reporting-relation",
      `reporting:${id}`,
      {
        employeeId: `employee:${id}`,
        managerEmployeeId: `employee:${manager}`,
        organizationUnitId,
      },
      overrides,
    )

  const history: ReadonlyArray<Draft> = [
    { resources: [relation("first", "second")] },
    {
      resources: [relation("first", "second", { revision: 2, from: "2025-06-01" })],
      corrections: [
        { type: "reporting-relation", id: "reporting:first", revision: 2, correctsRevision: 1 },
      ],
    },
  ]

  expect(
    apply(...history, { resources: [relation("second", "first", { to: "2025-06-01" })] }),
  ).toBe("valid")
  expect(
    apply(...history, { resources: [relation("second", "first", { to: "2025-06-02" })] }),
  ).toBe("invalid_organization")
})
