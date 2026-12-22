import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyAccountProfileRenameGuardAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/company-account-profile-rename-guard.adapter"

/** 従業員に接続した Account の表示名を直接変更させない保護文を作る公開境界。 */
export function buildCompanyAccountProfileRenameGuard(
  c: Context,
  ...input: Parameters<CompanyAccountProfileRenameGuardAdapter["build"]>
): ReturnType<CompanyAccountProfileRenameGuardAdapter["build"]> {
  return new CompanyAccountProfileRenameGuardAdapter(c).build(...input)
}
