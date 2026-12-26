import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { describe, expect, test } from "vitest"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const employee = {
  organizationId: CompanyOrganizationIdValue.DEFAULT,
  type: "employee",
  id: "employee:1",
  revision: 1,
  state: "active",
  effectiveFrom: CalendarDateValue.restore("2026-01-01"),
  effectiveTo: null,
  attributes: { personId: "person:1", employeeCode: "E001" },
} as const satisfies CompanyResourceDraft

describe("ResourceRevisionValue", () => {
  test("opaque IDと半開期間を持つイミュータブルEntityを生成する", () => {
    const resource = ResourceRevisionValue.create(employee)
    expect(resource).toBeInstanceOf(ResourceRevisionValue)
    if (!(resource instanceof ResourceRevisionValue)) {
      return
    }

    expect(resource.contains(CalendarDateValue.restore("2026-06-01"))).toBe(true)
    expect(resource.readText("personId")).toBe("person:1")
    expect(Object.isFrozen(resource)).toBe(true)
    expect(Object.isFrozen(resource.attributes)).toBe(true)
  })

  test("空白を含むIDと逆転期間を拒否する", () => {
    expect(ResourceRevisionValue.create({ ...employee, id: "employee 1" })).toEqual(
      expect.objectContaining({ code: "invalid_identifier" }),
    )
    expect(
      ResourceRevisionValue.create({
        ...employee,
        effectiveTo: CalendarDateValue.restore("2025-12-31"),
      }),
    ).toEqual(expect.objectContaining({ code: "invalid_period" }))
  })

  test("組織単位resourceを期間モデルへ変換する", () => {
    const resource = ResourceRevisionValue.create({
      ...employee,
      type: "organization-unit",
      id: "01900062-0000-7000-8000-000000000001",
      attributes: {
        organizationUnitId: "01900063-0000-7000-8000-000000000001",
        code: "ROOT",
        officialName: "Company",
        kind: "COMPANY",
        parentOrganizationUnitId: null,
      },
    })
    expect(resource).toBeInstanceOf(ResourceRevisionValue)
    if (!(resource instanceof ResourceRevisionValue)) {
      return
    }

    expect(OrganizationUnitPeriodValue.fromResource(resource)).toEqual(
      expect.objectContaining({
        code: "ROOT",
        kind: "COMPANY",
        parentOrganizationUnitId: null,
      }),
    )
  })

  test("SiteとWorkplaceを型付き属性で検証する", () => {
    const site = ResourceRevisionValue.create({
      ...employee,
      type: "site",
      id: "site:main",
      attributes: {
        code: "MAIN",
        officialName: "Main Site",
        legalEntityId: "legal-entity:primary",
        kind: "physical",
        timeZone: "Asia/Tokyo",
        countryCode: "JP",
      },
    })
    const workplace = ResourceRevisionValue.create({
      ...employee,
      type: "workplace",
      id: "workplace:main-office",
      attributes: {
        code: "MAIN-OFFICE",
        officialName: "Main Office",
        siteId: "site:main",
        kind: "office",
        organizationUnitId: null,
      },
    })

    expect(site).toBeInstanceOf(ResourceRevisionValue)
    expect(workplace).toBeInstanceOf(ResourceRevisionValue)
  })

  test("SiteとWorkplaceの不正な型固有属性を拒否する", () => {
    const invalidSite = ResourceRevisionValue.create({
      ...employee,
      type: "site",
      id: "site:main",
      attributes: {
        code: "main site",
        officialName: "Main Site",
        legalEntityId: "legal-entity:primary",
        kind: "physical",
        timeZone: "local",
        countryCode: "Japan",
      },
    })
    const invalidWorkplace = ResourceRevisionValue.create({
      ...employee,
      type: "workplace",
      id: "workplace:main-office",
      attributes: {
        code: "MAIN-OFFICE",
        officialName: "Main Office",
        siteId: "site main",
        kind: "desk",
      },
    })

    expect(invalidSite).toEqual(expect.objectContaining({ code: "invalid_resource" }))
    expect(invalidWorkplace).toEqual(expect.objectContaining({ code: "invalid_resource" }))
  })

  test("全resourceで未定義属性を受理しない", () => {
    expect(
      ResourceRevisionValue.create({
        ...employee,
        attributes: { ...employee.attributes, arbitrary: "value" },
      }),
    ).toEqual(expect.objectContaining({ code: "invalid_resource" }))
  })

  test("法人と会社文脈を法域・通貨・locale・timezone・会計年度付きで検証する", () => {
    expect(
      ResourceRevisionValue.create({
        ...employee,
        type: "legal-entity",
        id: "legal-entity:primary",
        attributes: {
          officialName: "Example Corporation",
          jurisdictionCountryCode: "US",
          registrationNumber: null,
          defaultCurrencyCode: "USD",
        },
      }),
    ).toBeInstanceOf(ResourceRevisionValue)
    expect(
      ResourceRevisionValue.create({
        ...employee,
        type: "company-profile",
        id: "company-profile:primary",
        attributes: {
          displayName: "Example",
          locale: "en-US",
          timeZone: "America/New_York",
          fiscalYearStartMonth: 1,
        },
      }),
    ).toBeInstanceOf(ResourceRevisionValue)
  })

  test.each([
    { address: { region: null, city: null, lines: [] } },
    { address: { region: "Example State", city: null, lines: [], country: "us" } },
    { address: { region: "Example State", city: null, lines: [], floor: "2" } },
    { phone: "" },
    { phone: "0".repeat(51) },
  ])("会社の住所と電話の誤りを断る: %j", (sender) => {
    const address = sender.address
    const create = (attributes: Record<string, unknown>) =>
      ResourceRevisionValue.create({
        ...employee,
        type: "company-profile",
        id: "company-profile:primary",
        attributes: {
          displayName: "Example",
          locale: "en-US",
          timeZone: "America/New_York",
          fiscalYearStartMonth: 1,
          ...attributes,
        },
      })
    expect(
      create({
        address: {
          country: "US",
          postalCode: null,
          region: "Example State",
          city: null,
          lines: [],
        },
        phone: "0".repeat(50),
      }),
    ).toBeInstanceOf(ResourceRevisionValue)
    expect(
      create(
        address === undefined
          ? sender
          : { address: { country: null, postalCode: null, ...address } },
      ),
    ).toBeInstanceOf(Error)
  })

  test("職務・組織役職・責務scope・合議体を型付きresourceとして検証する", () => {
    const resources = [
      {
        ...employee,
        type: "job",
        id: "job:engineer",
        attributes: { code: "ENGINEER", officialName: "Engineer" },
      },
      {
        ...employee,
        type: "organizational-office",
        id: "office:engineering-manager",
        attributes: {
          code: "ENGINEERING_MANAGER",
          officialName: "Engineering Manager",
          organizationUnitId: "organization-unit:engineering",
          positionId: "position:manager",
        },
      },
      {
        ...employee,
        type: "authority-scope",
        id: "authority-scope:budget",
        attributes: {
          scopeType: "amount",
          currencyCode: "USD",
          minimumAmount: 0,
          maximumAmount: 100_000,
        },
      },
      {
        ...employee,
        type: "collective-body",
        id: "collective-body:board",
        attributes: {
          code: "BOARD",
          officialName: "Board",
          quorumType: "percentage",
          quorumValue: 50,
          decisionRule: "majority",
        },
      },
    ] as const satisfies ReadonlyArray<CompanyResourceDraft>

    expect(
      resources
        .map((resource) => ResourceRevisionValue.create(resource))
        .every((resource) => resource instanceof ResourceRevisionValue),
    ).toBe(true)
    expect(
      ResourceRevisionValue.create({
        ...resources[2],
        attributes: {
          scopeType: "amount",
          currencyCode: "USD",
          minimumAmount: 101,
          maximumAmount: 100,
        },
      }),
    ).toEqual(expect.objectContaining({ code: "invalid_resource" }))
  })
})
