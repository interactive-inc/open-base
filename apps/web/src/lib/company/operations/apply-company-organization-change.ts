import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplyOrganizationChange } from "@open-base/core/company/organization/application/organization/apply-organization-change"

/** 組織の版付き変更を会社の不変条件で検査して適用する公開境界。 */
export function applyCompanyOrganizationChange(
  c: Context,
  inputDeps: ConstructorParameters<typeof ApplyOrganizationChange>[1],
  ...input: Parameters<ApplyOrganizationChange["execute"]>
): ReturnType<ApplyOrganizationChange["execute"]> {
  return new ApplyOrganizationChange(c, inputDeps).execute(...input)
}
