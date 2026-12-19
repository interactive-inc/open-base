import { CompanyRevisionRepository } from "@open-base/core/company/revision/infrastructure/repositories/company-revision.repository"
import { CompanyRevisionEntity } from "@open-base/core/company/revision/domain/entities/company-revision.entity"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/interface/ports/company-resources"

export function openCompanyRevisionRepository(
  context: ConstructorParameters<typeof CompanyRevisionRepository>[0],
) {
  const repository = new CompanyRevisionRepository(context)
  return async (change: CompanyChangeValue): Promise<CompanyResourceWriteResult> => {
    const entry = CompanyRevisionEntity.create(change)
    if (entry instanceof Error) return { kind: "invalid", error: entry }
    return repository.save(entry)
  }
}
