import { expect, test } from "vitest"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import {
  departmentOf,
  organizationOf,
  periodOf,
} from "@open-base/core/external/organization/test/organization.test-support"

const id = "11111111-1111-4111-8111-111111111111"
const valid = (value: unknown) =>
  OrganizationChangeValue.departmentCommandSchema.safeParse(value).success

test("法人番号は検査用数字の合う13桁か null だけを受け付け、別名は重ねない", () => {
  expect(OrganizationChangeValue.schema.safeParse(organizationOf()).success).toBe(true)
  expect(
    OrganizationChangeValue.schema.safeParse(organizationOf({ corporate_number: null })).success,
  ).toBe(true)
  expect(
    OrganizationChangeValue.schema.safeParse(organizationOf({ corporate_number: "1999999999990" }))
      .success,
  ).toBe(false)
  expect(
    OrganizationChangeValue.schema.safeParse(organizationOf({ aliases: ["Example", "Example"] }))
      .success,
  ).toBe(false)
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
