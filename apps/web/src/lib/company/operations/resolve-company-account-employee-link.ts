import { ReadAccountEmployeeLink } from "@open-base/core/company/profile/interface/queries/read-account-employee-link"
import {
  ResolveAccountEmployeeLink,
  type AccountEligibilityPort,
  type AccountEligibilityPortResult,
  type AccountEmployeeLinkQuery,
  type ResolveAccountEmployeeLinkResult,
} from "@open-base/core/company/profile/lib/workforce/resolve-account-employee-link"

export type CompanyAccountEligibility = AccountEligibilityPort

export type CompanyAccountEligibilityResult = AccountEligibilityPortResult

/** Account と従業員の対応を、呼び出し側の Account 適格性で検査して解決する公開境界。 */
export function resolveCompanyAccountEmployeeLink(
  c: ConstructorParameters<typeof ReadAccountEmployeeLink>[0],
  eligibility: AccountEligibilityPort,
  query: AccountEmployeeLinkQuery,
): Promise<ResolveAccountEmployeeLinkResult> {
  return new ResolveAccountEmployeeLink(new ReadAccountEmployeeLink(c), eligibility).execute({
    query,
  })
}
