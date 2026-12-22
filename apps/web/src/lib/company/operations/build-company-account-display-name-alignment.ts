import type { Context } from "@open-base/core/lib/database/execution-context"
import { AlignAccountDisplayNameToEmployeeAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/align-account-display-name-to-employee.adapter"

/** Account の表示名を従業員の氏名へ揃える文を作る公開境界。 */
export function buildCompanyAccountDisplayNameAlignment(
  c: Context,
  ...input: Parameters<AlignAccountDisplayNameToEmployeeAdapter["buildAlignment"]>
): ReturnType<AlignAccountDisplayNameToEmployeeAdapter["buildAlignment"]> {
  return new AlignAccountDisplayNameToEmployeeAdapter(c).buildAlignment(...input)
}
