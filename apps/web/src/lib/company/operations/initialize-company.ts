import { createContext } from "@open-base/core/lib/database/execution-context"
import { InitializeCompany } from "@open-base/core/company/organization/application/organization/initialize-company"
import { CompanyBootstrapRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/company-bootstrap.repository"

/** 最初の会社と既定の組織を、呼び出し側の確定条件と同じ transaction で作る公開境界。 */
export function initializeCompany(
  c: Omit<
    ConstructorParameters<typeof InitializeCompany>[1],
    "companyBootstrapRepository" | "commitAssertions"
  > &
    Readonly<{
      bootstrap: {
        env: ConstructorParameters<typeof CompanyBootstrapRepository>[0]["env"]
        commitAssertions?: ReadonlyArray<D1PreparedStatement>
      }
    }>,
  ...input: Parameters<InitializeCompany["execute"]>
): ReturnType<InitializeCompany["execute"]> {
  const { bootstrap, ...context } = c
  const execution = createContext(bootstrap)
  return new InitializeCompany(execution, {
    ...context,
    companyBootstrapRepository: new CompanyBootstrapRepository(execution),
    commitAssertions: bootstrap.commitAssertions,
  }).execute(...input)
}
