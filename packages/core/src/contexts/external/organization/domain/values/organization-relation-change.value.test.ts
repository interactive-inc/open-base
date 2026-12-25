import { expect, test } from "vitest"
import { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"
import {
  organizationId,
  relationOf,
} from "@open-base/core/external/organization/test/organization.test-support"

test("始まりと終わりの日とメモは分からなければ null で持ち、余分な空白を除く", () => {
  expect(new OrganizationRelationChangeValue(relationOf())).toMatchObject({
    starts_on: null,
    ends_on: null,
    note: null,
    revision: 1,
  })
  expect(new OrganizationRelationChangeValue(relationOf({ note: " Regular member " })).note).toBe(
    "Regular member",
  )
})

test("終わりの日は始まりの日より後にし、自分自身との関係を断る", () => {
  const valid = (extra: Parameters<typeof relationOf>[0]) => () =>
    new OrganizationRelationChangeValue(relationOf(extra))
  expect(valid({ starts_on: "2027-04-01", ends_on: "2027-04-02" })).not.toThrow()
  expect(valid({ ends_on: "2027-04-01" })).not.toThrow()
  expect(valid({ starts_on: "2027-04-01", ends_on: "2027-04-01" })).toThrow()
  expect(valid({ starts_on: "2027-04-02", ends_on: "2027-04-01" })).toThrow()
  expect(valid({ starts_on: "2027-02-30" })).toThrow()
  expect(valid({ to_organization_id: organizationId })).toThrow()
  expect(valid({ note: " " })).toThrow()
})
