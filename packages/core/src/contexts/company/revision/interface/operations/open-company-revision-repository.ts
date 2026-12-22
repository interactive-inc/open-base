import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyRevisionRepository } from "@open-base/core/company/revision/infrastructure/repositories/company-revision.repository"
import { CompanyRevisionEntity } from "@open-base/core/company/revision/domain/entities/company-revision.entity"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"

export class OpenCompanyRevisionRepository {
  readonly append: (change: CompanyChangeValue) => Promise<CompanyResourceWriteResult>
  constructor(c: Context, options: Parameters<CompanyRevisionRepository["save"]>[0]) {
    const repository = new CompanyRevisionRepository(c)

    this.append = async (change) => {
      const entry = CompanyRevisionEntity.create(change)

      if (entry instanceof Error) {
        return { kind: "invalid", error: entry }
      }

      return repository.save(options, entry)
    }

    Object.freeze(this)
  }
}
