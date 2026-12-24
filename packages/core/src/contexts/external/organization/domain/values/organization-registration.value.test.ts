import { expect, test } from "vitest"
import { OrganizationRegistrationValue } from "@open-base/core/external/organization/domain/values/organization-registration.value"

const crm = { kind: "crm-account", id: "A-1" }

test("依頼の要約は、受付に保存済みのものと同じ値になる", async () => {
  expect(
    await new OrganizationRegistrationValue({
      name: " Example Holdings ",
      aliases: ["Example "],
      links: [crm],
      reason: " Imported from the CRM",
    }).digest(),
  ).toBe("dabbaf1f578d3f0554b61a0b56ce2d1990b612b3594898fec052f20c5adcad5d")
  expect(
    await new OrganizationRegistrationValue({
      name: "Example Holdings",
      links: [{ kind: "email", id: " You@Example.com" }],
    }).digest(),
  ).toBe("b9f6fba4789068db3a18ece153691bc243750a58fd1757af7b5a6afaa5c34c30")
})

test("照合だけに使う外部リンクは、同じ形にそろえて探すのに使い、依頼の要約には含めない", async () => {
  const registration = { name: "Example Holdings", links: [crm] }
  const value = new OrganizationRegistrationValue({
    ...registration,
    matchLinks: [{ kind: "email", id: " You@Example.com " }],
  })
  expect(value.links).toEqual([crm])
  expect(value.wantedLinks).toEqual([crm, { kind: "email", id: "you@example.com" }])
  expect(await value.digest()).toBe(await new OrganizationRegistrationValue(registration).digest())
})
