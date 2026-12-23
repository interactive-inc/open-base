import type {
  AccountEligibilityPort,
  AccountEligibilityPortResult,
} from "@open-base/core/company/profile/interface/queries/resolve-account-employee-link"
import type { SystemAccountId } from "@open-base/core/company/kernel/lib/workforce-id"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IsAccountActive } from "@open-base/core/system/identity/interface/queries/is-account-active"

/** API 合成層で System Account の利用可否を Company の抽象境界へ接続する。 */
export class SystemAccountEligibilityAdapter implements AccountEligibilityPort {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async evaluate(accountId: SystemAccountId): Promise<AccountEligibilityPortResult> {
    const parsed = zAccountId.safeParse(accountId)

    if (!parsed.success) {
      return { ok: true, eligible: false }
    }

    const active = await new IsAccountActive(this.c).execute({ accountId: parsed.data })

    if (active instanceof Error) {
      return { ok: false, cause: active }
    }

    return { ok: true, eligible: active }
  }
}
