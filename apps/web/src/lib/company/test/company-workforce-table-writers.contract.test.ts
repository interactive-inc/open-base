import { productionSources, sourceText } from "@tests/sources"
import { expect, test } from "vitest"

const productionFiles = productionSources("company")
  .filter((file) => !file.includes("/talent/reviews/") && !file.includes("/routes/talent.reviews."))
  .filter(
    (file) =>
      !file.endsWith(".test.ts") && !file.endsWith(".test-support.ts") && !file.startsWith("test/"),
  )
  .sort()

const WRITES_WORKFORCE_TABLE =
  /(?:INSERT(?:\s+OR\s+[A-Z]+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:company_(?:employees|employments|account_employee_links)\b|\$\{(?:employees|employments|accountEmployeeLinks)\})|\.(?:insert|update|delete)\(\s*(?:employees|employments|accountEmployeeLinks)\s*\)/u

/**
 * 従業員、雇用、Account との対応の表は、公開 resource の投影として書く。
 *
 * 表を手で書く実装が増えると、同じ事実を公開履歴と表の二か所へ別々に書く状態へ戻る。表へ書く
 * 製品のコードを次の 4 つに固定し、増やすときはこの一覧と理由を一緒に変える。
 */
const ALLOWED_WRITERS = [
  // 公開した雇用を、雇用の表と期間へ投影する。
  "packages/core/src/contexts/company/employment/infrastructure/adapters/employee/company-employment-resource-projection.adapter.ts",
  // 公開した人、従業員、Account との対応を表へ投影する。
  "packages/core/src/contexts/company/workforce/infrastructure/adapters/employee/company-workforce-resource-projection.adapter.ts",
  // 公開履歴へ未接続の雇用への人事発令と、訂正で元の発令を戻す段階の一時的な開き直し。
  "packages/core/src/database/statements/company/employment/employment-changes.ts",
  // 会社の初期構築の、Account と従業員の対応の挿入。
  "packages/core/src/database/statements/company/profile/profile-changes.ts",
]

test("従業員、雇用、対応の表へ書く製品のコードを、投影と決められた例外に限る", () => {
  const writers = productionFiles.filter((file) => WRITES_WORKFORCE_TABLE.test(sourceText(file)))

  expect(writers).toEqual(ALLOWED_WRITERS.toSorted())
})

const WRITES_ORGANIZATION_PERIOD =
  /(?:INSERT(?:\s+OR\s+[A-Z]+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:company_organization_(?:assignment|responsibility)_period_versions\b|\$\{organization(?:Assignment|Responsibility)PeriodVersions\})/u

/**
 * 所属と責務の期間は、人事発令と組織変更が同じ変更の計算結果から、公開 resource と同じ batch で書く。
 * 期間と公開 resource は期間の対応表で結ぶ。書く製品のコードを次の 3 つに固定する。
 */
const ALLOWED_ORGANIZATION_PERIOD_WRITERS = [
  // 組織変更と、公開した所属と責務の投影が渡す期間を書く。
  "packages/core/src/contexts/company/organization/infrastructure/adapters/organization/organization-unit-change-statement.adapter.ts",
  // 人事発令が計算した所属と責務の期間を書く。
  "packages/core/src/database/statements/company/organization/assignment-changes.ts",
  // 会社の初期構築の最初の所属と責務を書く。
  "packages/core/src/contexts/company/organization/infrastructure/repositories/organization/company-bootstrap.repository.ts",
]

test("所属と責務の期間へ書く製品のコードを、決められた 3 つに限る", () => {
  const writers = productionFiles.filter((file) =>
    WRITES_ORGANIZATION_PERIOD.test(sourceText(file)),
  )

  expect(writers).toEqual(ALLOWED_ORGANIZATION_PERIOD_WRITERS.toSorted())
})
