import type { SystemAccountId } from "@open-base/core/company/kernel/domain/values/system-account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IsAccountActive } from "@open-base/core/system/identity/interface/queries/is-account-active"
import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

type EligibilityResult =
  | Readonly<{ ok: true; eligible: boolean }>
  | Readonly<{ ok: false; cause: unknown }>

/** API 合成層で System Account の利用可否を Company の抽象境界へ接続する。 */
export class SystemAccountEligibilityAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async evaluate(accountId: SystemAccountId): Promise<EligibilityResult> {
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
