import { vi } from "vitest"
import { ResolveCompanyProcedureTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-task.adapter"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { captureMethod } from "@tests/capture-method"

/** 開く段階の候補を、一つの段階に置ける人数を超える101人に増やす。戻すには、返した値の `mockRestore` を呼ぶ。 */
export function crowdDecisionTask() {
  const original = captureMethod(ResolveCompanyProcedureTaskAdapter.prototype, "execute")
  return vi
    .spyOn(ResolveCompanyProcedureTaskAdapter.prototype, "execute")
    .mockImplementation(async function (this: ResolveCompanyProcedureTaskAdapter, props) {
      const resolved = await original(this, props)
      if (resolved === null || resolved instanceof Error) {
        throw resolved ?? new Error("task missing")
      }
      const candidates = Array.from({ length: 101 }, () => ({
        ...resolved.task.candidates[0]!,
        accountId: new AccountIdValue({ value: crypto.randomUUID() }).value,
      }))
      return { ...resolved, task: { ...resolved.task, candidates } }
    })
}
