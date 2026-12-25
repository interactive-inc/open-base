import { productionSources, sourceText } from "@tests/sources"
import { expect, test } from "vitest"

const productionFiles = productionSources("company")
  .filter((file) => !file.includes("/talent/reviews/") && !file.includes("/routes/talent.reviews."))
  .filter(
    (file) =>
      !file.endsWith(".test.ts") && !file.endsWith(".test-support.ts") && !file.startsWith("test/"),
  )
  .sort()

const WRITES_EMPLOYEE_TABLE =
  /(?:INSERT(?:\s+OR\s+[A-Z]+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:company_employees\b|\$\{employees\})|\.(?:insert|update|delete)\(\s*employees\s*\)/u

test("今日の従業員の表へ書く製品のコードを、台帳から作り直すところだけに限る", () => {
  expect(productionFiles.filter((file) => WRITES_EMPLOYEE_TABLE.test(sourceText(file)))).toEqual([
    "packages/core/src/contexts/company/revision/infrastructure/adapters/company-today.adapter.ts",
  ])
})
