import { expect, test } from "vitest"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"
import {
  departmentOf,
  organizationOf,
  periodOf,
} from "@open-base/core/external/organization/test/organization.test-support"

const id = "11111111-1111-4111-8111-111111111111"
const valid = (value: ReturnType<typeof departmentOf>) => {
  try {
    return new DepartmentChangeValue(value) instanceof DepartmentChangeValue
  } catch {
    return false
  }
}

test("法人番号は検査用数字の合う13桁か null だけを受け付け、別名は重ねない", () => {
  expect(new OrganizationChangeValue(organizationOf()).corporate_number).toBe("9999999999990")
  expect(
    new OrganizationChangeValue(organizationOf({ corporate_number: null })).corporate_number,
  ).toBeNull()
  expect(
    () => new OrganizationChangeValue(organizationOf({ corporate_number: "1999999999990" })),
  ).toThrow("invalid corporate number")
  expect(
    () => new OrganizationChangeValue(organizationOf({ aliases: ["Example", "Example"] })),
  ).toThrow("duplicate aliases")
})

test("外部リンクの種類は、小文字の英字と数字を点、下線、ハイフンの一つずつでつなぐ", () => {
  const links = (kind: string) => [{ kind, id: "A-1" }]
  for (const kind of ["crm", "crm-account", "crm_account", "crm.region.account", "a".repeat(100)]) {
    expect(new OrganizationChangeValue(organizationOf({ links: links(kind) })).links).toEqual(
      links(kind),
    )
  }
  for (const kind of ["CRM", ".crm", "crm_", "crm._account", "crm/account", "a".repeat(101)]) {
    expect(() => new OrganizationChangeValue(organizationOf({ links: links(kind) }))).toThrow()
  }
})

test("部署の期間は隙間なく続き、最後の期間だけが続いていられる", () => {
  expect(valid(departmentOf(id, [periodOf("2027-04-01", null)]))).toBe(true)
  expect(
    valid(
      departmentOf(id, [
        periodOf("2027-04-01", "2027-10-01"),
        periodOf("2027-10-01", null, { name: "Sales and Marketing" }),
      ]),
    ),
  ).toBe(true)
  // 隙間、重なり、途中で終わらない期間、開始日と同じ終了日を拒否する。
  expect(
    valid(departmentOf(id, [periodOf("2027-04-01", "2027-10-01"), periodOf("2027-10-02", null)])),
  ).toBe(false)
  expect(
    valid(departmentOf(id, [periodOf("2027-04-01", "2027-10-01"), periodOf("2027-09-01", null)])),
  ).toBe(false)
  expect(
    valid(departmentOf(id, [periodOf("2027-04-01", null), periodOf("2027-10-01", null)])),
  ).toBe(false)
  expect(valid(departmentOf(id, [periodOf("2027-04-01", "2027-04-01")]))).toBe(false)
  // 自分を親にしない。
  expect(valid(departmentOf(id, [periodOf("2027-04-01", null, { parent_id: id })]))).toBe(false)
})

test("終わり方は最後の期間の終了日と対応し、自分には統合しない", () => {
  const ended = [periodOf("2027-04-01", "2028-04-01")]
  expect(valid(departmentOf(id, ended, { ending: { type: "closed" } }))).toBe(true)
  expect(valid(departmentOf(id, ended))).toBe(false)
  expect(
    valid(departmentOf(id, [periodOf("2027-04-01", null)], { ending: { type: "closed" } })),
  ).toBe(false)
  expect(valid(departmentOf(id, ended, { ending: { type: "merged", into_id: id } }))).toBe(false)
})

test("検査用数字が算式に合う13桁だけを法人番号として受け付ける", () => {
  // 架空の基礎番号 999999999990 の Σ Pn×Qn は 153 で9の倍数なので、検査用数字は 9。
  expect(OrganizationChangeValue.isCorporateNumber("9999999999990")).toBe(true)
  expect(OrganizationChangeValue.isCorporateNumber("1999999999990")).toBe(false)
  expect(OrganizationChangeValue.isCorporateNumber("999999999999")).toBe(false)
  expect(OrganizationChangeValue.isCorporateNumber("99999999999901")).toBe(false)
  expect(OrganizationChangeValue.isCorporateNumber("999999999999a")).toBe(false)
  // 検査用数字は1から9で、0にはならない。
  expect(OrganizationChangeValue.isCorporateNumber("0000000000000")).toBe(false)
})

test("最下位の桁から奇数の桁を1倍、偶数の桁を2倍で数える", () => {
  // 基礎番号 000000000001 は P1 = 1 で Σ = 1、検査用数字は 8。
  expect(OrganizationChangeValue.isCorporateNumber("8000000000001")).toBe(true)
  // 基礎番号 000000000010 は P2 = 1 で Σ = 2、検査用数字は 7。
  expect(OrganizationChangeValue.isCorporateNumber("7000000000010")).toBe(true)
  expect(OrganizationChangeValue.isCorporateNumber("8000000000010")).toBe(false)
  // Σ が9の倍数なら検査用数字は9。
  expect(OrganizationChangeValue.isCorporateNumber("9000000000000")).toBe(true)
})

test("ウェブサイトは http か https の URL だけ、数は0以上の整数、設立の年は4桁までの西暦、決算の月は1から12を受け付ける", () => {
  const known = {
    website: "https://example.com/about",
    region: "Tokyo",
    industry: "Printing",
    employee_count: 0,
    capital_yen: 10_000_000,
    established_year: 1998,
    representative_name: "Example Taro",
    annual_revenue_yen: 0,
    fiscal_year_end_month: 12,
  }
  expect(new OrganizationChangeValue(organizationOf(known))).toMatchObject(known)
  const nothing = {
    website: null,
    region: null,
    industry: null,
    employee_count: null,
    capital_yen: null,
    established_year: null,
    representative_name: null,
    annual_revenue_yen: null,
    fiscal_year_end_month: null,
  }
  expect(new OrganizationChangeValue(organizationOf(nothing))).toMatchObject(nothing)
  for (const extra of [
    { website: "javascript:alert(1)" },
    { website: "example.com" },
    { region: " " },
    { industry: "" },
    { employee_count: -1 },
    { capital_yen: 1.5 },
    { established_year: 0 },
    { established_year: 19980401 },
    { name_kana: "" },
    { representative_name: " " },
    { annual_revenue_yen: -1 },
    { fiscal_year_end_month: 0 },
    { fiscal_year_end_month: 13 },
  ]) {
    expect(() => new OrganizationChangeValue(organizationOf(extra))).toThrow()
  }
})
