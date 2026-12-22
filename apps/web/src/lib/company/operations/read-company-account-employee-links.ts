import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"

/** Account と従業員の対応を会社営業日で読む公開境界。 */
export function readCompanyAccountEmployeeLinks(
  c: ConstructorParameters<typeof ReadCompanyAccountEmployeeLinks>[0],
  ...input: Parameters<ReadCompanyAccountEmployeeLinks["findMany"]>
): ReturnType<ReadCompanyAccountEmployeeLinks["findMany"]> {
  return new ReadCompanyAccountEmployeeLinks(c).findMany(...input)
}
