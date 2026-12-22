import { createContext } from "@open-base/core/lib/database/execution-context"
import { CompanyEmploymentMovementsRepository } from "@open-base/core/company/personnel/infrastructure/repositories/employee-lifecycle/company-employment-movements.repository"

/** 期間内の入退社の動きを読む公開境界。 */
export function readCompanyEmploymentMovements(
  c: ConstructorParameters<typeof CompanyEmploymentMovementsRepository>[0],
  ...input: Parameters<CompanyEmploymentMovementsRepository["find"]>
): ReturnType<CompanyEmploymentMovementsRepository["find"]> {
  return new CompanyEmploymentMovementsRepository(createContext(c)).find(...input)
}
