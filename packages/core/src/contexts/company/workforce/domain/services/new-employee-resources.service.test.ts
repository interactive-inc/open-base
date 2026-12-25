import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { NewEmployeeResourcesService } from "@open-base/core/company/workforce/domain/services/new-employee-resources.service"
import { expect, test } from "vitest"

const declaration = {
  employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
  officialName: "Example Person",
  employeeCode: "E001",
  email: "you@example.com",
  startsOn: CalendarDateValue.restore("2026-09-01"),
}
const personId = CompanyIdValue.derive("person", declaration.employeeId)

test("人と従業員を同じ開始日の最初の版として組み立てる", () => {
  const resources = new NewEmployeeResourcesService().create({ ...declaration, account: null })

  expect(
    resources.map((resource) => [
      resource.type,
      resource.id,
      resource.revision,
      resource.effectiveFrom,
    ]),
  ).toEqual([
    ["person", personId, 1, "2026-09-01"],
    ["employee", declaration.employeeId, 1, "2026-09-01"],
  ])
  expect(resources[1]?.attributes).toEqual({ personId, employeeCode: "E001" })
})

test("Accountとの対応は、宣言された開始日で加える", () => {
  const resources = new NewEmployeeResourcesService().create({
    ...declaration,
    account: {
      id: "f3b9abc8-e975-4769-98eb-ffca70786ee5",
      startsOn: CalendarDateValue.restore("2026-09-15"),
    },
  })

  expect(resources.at(-1)).toMatchObject({
    type: "account-employee-link",
    id: CompanyIdValue.derive("account-link", declaration.employeeId),
    effectiveFrom: "2026-09-15",
    attributes: {
      accountId: "f3b9abc8-e975-4769-98eb-ffca70786ee5",
      employeeId: declaration.employeeId,
    },
  })
})
