import { expect, test } from "vitest"
import { ResolveAccountEmployeeLink } from "@open-base/core/company/profile/interface/queries/resolve-account-employee-link"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"

test("対応が一意でも資格の照会に失敗したら本人として扱わない", async () => {
  const accountId = WorkforceIdValue.restore(
    "system_account",
    "01900060-0000-7000-8000-e53d7d4223a9",
  )
  const employeeId = WorkforceIdValue.restore("employee", "01900060-0000-7000-8000-e53d7d4223aa")
  const record = { link: { accountId, employeeId } }
  let checks = 0
  const eligibility = {
    async evaluate() {
      checks++
      throw new Error("unavailable")
    },
  }
  for (const records of [[record, record], [record]]) {
    const operation = new ResolveAccountEmployeeLink(
      {
        async find() {
          return { ok: true, records }
        },
      },
      eligibility,
    )
    expect((await operation.execute({ query: { kind: "by_account", accountId } })).kind).toBe(
      records.length === 1 ? "unavailable" : "invalid_link",
    )
  }
  expect(checks).toBe(1)
})
