import { expect, test } from "vitest"
import { PrivacyProvisionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"
import { provisionOf } from "@open-base/core/compliance/privacy/test/privacy.test-support"

const retainUntil = (method: "contract" | "bulk" | "each", day: string) =>
  new PrivacyProvisionValue(
    provisionOf({ recording_method: method, first_provided_on: day, last_provided_on: day }),
  ).retainUntil

test("契約書で代えた記録は最後の提供から1年、一括と都度の記録は3年保存する", () => {
  expect(retainUntil("contract", "2027-04-10")).toBe("2028-04-10")
  expect(retainUntil("bulk", "2027-04-10")).toBe("2030-04-10")
  expect(retainUntil("each", "2027-04-10")).toBe("2030-04-10")
})

test("2月29日はSQLiteの日付の計算と同じく翌年の3月1日にする", () => {
  expect(retainUntil("contract", "2028-02-29")).toBe("2029-03-01")
})
