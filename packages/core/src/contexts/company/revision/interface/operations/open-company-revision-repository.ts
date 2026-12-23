import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyRevisionRepository } from "@open-base/core/company/revision/infrastructure/repositories/company-revision.repository"
import { CompanyRevisionEntity } from "@open-base/core/company/revision/domain/entities/company-revision.entity"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"

type Deps = Readonly<{
  /** 会社の版と同じバッチで書く、組織の側の投影。 */
  projection: Parameters<CompanyRevisionRepository["save"]>[0]
}>

export class OpenCompanyRevisionRepository {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async append(change: CompanyChangeValue): Promise<CompanyResourceWriteResult> {
    const entry = CompanyRevisionEntity.create(change)

    if (entry instanceof Error) {
      return { kind: "invalid", error: entry }
    }

    return new CompanyRevisionRepository(this.c).save(this.deps.projection, entry)
  }
}
