import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyAccountDisplayNameProjectionAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/company-account-display-name-projection.adapter"

/** Account の表示名を会社の正本から読む式を作る公開境界。 */
export function projectCompanyAccountDisplayName(
  c: Context,
  ...input: Parameters<CompanyAccountDisplayNameProjectionAdapter["project"]>
): ReturnType<CompanyAccountDisplayNameProjectionAdapter["project"]> {
  return new CompanyAccountDisplayNameProjectionAdapter(c).project(...input)
}
