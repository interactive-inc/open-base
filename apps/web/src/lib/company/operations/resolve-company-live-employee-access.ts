import { ResolveLiveEmployeeAccess } from "@open-base/core/company/workforce/interface/queries/resolve-live-employee-access"

/** 在籍中の従業員の利用可否を解決する公開境界。 */
export function resolveCompanyLiveEmployeeAccess(
  c: ConstructorParameters<typeof ResolveLiveEmployeeAccess>[0],
  ...input: Parameters<ResolveLiveEmployeeAccess["resolveLiveEmployeeAccess"]>
): ReturnType<ResolveLiveEmployeeAccess["resolveLiveEmployeeAccess"]> {
  return new ResolveLiveEmployeeAccess(c).resolveLiveEmployeeAccess(...input)
}
