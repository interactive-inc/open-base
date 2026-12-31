import { expect, test } from "vitest"
import { CompanyResourceAttributesValue } from "@open-base/core/company/revision/domain/values/company-resource-attributes.value"
import { CompanyStructureDefinitionValue } from "@open-base/core/company/revision/domain/values/company-structure-definition.value"

const cases: Readonly<
  Record<CompanyStructureDefinitionValue["type"], Readonly<Record<string, unknown>>>
> = {
  "legal-entity": {
    officialName: "社名",
    jurisdictionCountryCode: "JP",
    registrationNumber: null,
    defaultCurrencyCode: "JPY",
  },
  site: {
    code: "A",
    officialName: "事業所",
    legalEntityId: "company",
    kind: "physical",
    timeZone: "Asia/Tokyo",
    countryCode: "JP",
  },
  workplace: {
    code: "B",
    officialName: "職場",
    siteId: "site",
    kind: "office",
    organizationUnitId: null,
  },
  "organization-unit": {
    organizationUnitId: "section",
    code: "s",
    officialName: "課",
    kind: "TEAM",
    parentOrganizationUnitId: null,
  },
  assignment: {
    employeeId: "e",
    employmentId: "m",
    organizationUnitId: "u",
    assignmentType: "CONCURRENT",
    positionTitle: null,
  },
  "reporting-relation": { employeeId: "e", managerEmployeeId: "m", organizationUnitId: "u" },
  job: { code: "j", officialName: "職務" },
  position: { code: "p", officialName: "職位", jobId: null, rank: 2, description: "説明" },
  grade: { code: "g", officialName: "等級", rank: 3, description: null },
  "grade-assignment": { employeeId: "e", employmentId: "m", gradeId: "g" },
  "organizational-office": {
    code: "b",
    officialName: "役職",
    organizationUnitId: "u",
    positionId: "p",
  },
  "office-assignment": { employeeId: "e", employmentId: "m", organizationalOfficeId: "b" },
  responsibility: { code: "r", officialName: "窓口" },
  "authority-scope": { scopeType: "region", regionCode: "north" },
  "responsibility-assignment": {
    responsibilityId: "r",
    holderType: "collective-body",
    holderId: "h",
    authorityScopeId: null,
    delegationAllowed: false,
  },
  "collective-body": {
    code: "b",
    officialName: "委員会",
    quorumType: "percentage",
    quorumValue: 100,
    decisionRule: "qualified-majority",
  },
  "collective-body-membership": {
    collectiveBodyId: "b",
    employeeId: "e",
    role: "member",
    voting: true,
  },
  "organizational-authority": {
    employeeId: "e",
    employmentId: "m",
    scopeType: "authority-scope",
    scopeId: "scope",
    authority: "review",
  },
  "account-employee-link": { accountId: "a", employeeId: "e" },
  "personnel-action": { actionType: "change" },
}

test("勤務先、所属と権限の記録では、案内した項目を同じ条件で書き込み、読み直せる", () => {
  for (const [type, fields] of Object.entries(cases)) {
    if (!CompanyStructureDefinitionValue.isType(type)) {
      throw new Error(type)
    }

    const definition = CompanyStructureDefinitionValue.forType(type)

    expect(definition.accepts(fields)).toBe(true)
    expect(CompanyResourceAttributesValue.create({ type, fields })).toMatchObject({ type, fields })
    expect(CompanyResourceAttributesValue.restore({ type, fields })).toMatchObject({ type, fields })
    for (const extra of ["other", "constructor", "toString", "__proto__"]) {
      const unknown = { ...fields, [extra]: "extra" }

      expect(definition.accepts(unknown)).toBe(false)
      expect(CompanyResourceAttributesValue.create({ type, fields: unknown })).toBeInstanceOf(Error)
      expect(CompanyResourceAttributesValue.restore({ type, fields: unknown })).toBeInstanceOf(
        Error,
      )
    }

    if (type === "authority-scope") {
      expect(definition.fields).toEqual([])
      continue
    }

    expect(definition.fields.map((field) => field.name)).toEqual(Object.keys(fields))
    for (const { name, optional } of definition.fields) {
      const partial = Object.fromEntries(Object.entries(fields).filter(([key]) => key !== name))

      expect(definition.accepts(partial)).toBe(optional)
      expect(definition.accepts({ ...fields, [name]: undefined })).toBe(optional)
    }
  }
})

test("権限の対象と金額の上下限を混ぜず、通貨や上下限の逆転も調べる", () => {
  const definition = CompanyStructureDefinitionValue.forType("authority-scope")
  const amount = { scopeType: "amount", minimumAmount: 0, maximumAmount: 100, currencyCode: "JPY" }

  expect(definition.accepts(null)).toBe(false)
  for (const scopeType of ["organization-unit", "legal-entity", "site", "workplace"]) {
    expect(definition.accepts({ scopeType, scopeId: "a" })).toBe(true)
    expect(definition.accepts({ scopeType, scopeId: "a", regionCode: "x" })).toBe(false)
    expect(definition.accepts({ scopeType, scopeId: " " })).toBe(false)
  }
  expect(definition.accepts({ scopeType: "region", regionCode: " " })).toBe(false)
  expect(definition.accepts({ ...amount, minimumAmount: 100 })).toBe(true)
  expect(definition.accepts({ ...amount, minimumAmount: null, maximumAmount: null })).toBe(true)
  for (const patch of [
    { scopeId: "x" },
    { currencyCode: "jp" },
    { minimumAmount: -1 },
    { minimumAmount: 101 },
    { maximumAmount: 0 },
    { maximumAmount: Infinity },
    { minimumAmount: NaN },
  ]) {
    expect(definition.accepts({ ...amount, ...patch })).toBe(false)
  }
})

test("合議の定足数と委任の可否は指定できる値に限る", () => {
  const decision = CompanyStructureDefinitionValue.forType("collective-body")
  const responsibility = CompanyStructureDefinitionValue.forType("responsibility-assignment")

  for (const quorumValue of [0, 1.5, 101, "20"]) {
    expect(decision.accepts({ ...cases["collective-body"], quorumValue })).toBe(false)
  }
  expect(
    decision.accepts({ ...cases["collective-body"], quorumType: "count", quorumValue: 1 }),
  ).toBe(true)
  expect(
    responsibility.accepts({ ...cases["responsibility-assignment"], delegationAllowed: 1 }),
  ).toBe(false)
  expect(
    responsibility.accepts({ ...cases["responsibility-assignment"], holderType: "person" }),
  ).toBe(false)
})

test("保存先の制限を指定しても標準の検査は変えない", () => {
  const unit = CompanyStructureDefinitionValue.forType("organization-unit")
  const grade = CompanyStructureDefinitionValue.forType("grade")
  const long = { ...cases["organization-unit"], organizationUnitId: "a".repeat(129) }
  const large = { ...cases.grade, rank: Number.MAX_SAFE_INTEGER + 1 }

  expect(unit.accepts(long, { unitIdLength: 128 })).toBe(false)
  expect(unit.accepts(long)).toBe(true)
  expect(
    unit.accepts({ ...long, organizationUnitId: "a".repeat(256) }, { unitIdLength: 300 }),
  ).toBe(false)
  expect(unit.accepts({ ...long, code: "\0code" }, { rejectLeadingNul: true })).toBe(false)
  expect(grade.accepts(large, { rank: "integer" })).toBe(true)
  expect(grade.accepts(large)).toBe(false)
  expect(CompanyStructureDefinitionValue.isType("constructor")).toBe(false)
  expect(CompanyStructureDefinitionValue.isType("employment")).toBe(false)
  expect(grade.accepts(Object.create(cases.grade))).toBe(false)
})
