import { expect, test } from "vitest"
import { operationalTests } from "./operational-acceptance"

test("業務体系の各項目に実行対象の受入試験があり、年次と復旧の試験を含む", () => {
  const { files } = operationalTests()
  for (const name of [
    "employee-year.integration.d1",
    "long-quotation.d1",
    "purchase-payment.d1",
    "verify-restoration",
  ]) {
    expect(
      files.some((file) => file.endsWith(name + ".test.ts")),
      name,
    ).toBe(true)
  }
})
