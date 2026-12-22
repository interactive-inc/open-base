import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyProfileChangeEntity } from "@open-base/core/company/workforce/domain/entities/company-profile-change.entity"

type AppendChange = (change: CompanyChangeValue) => Promise<CompanyResourceWriteResult>

export class CompanyProfileChangeRepository {
  constructor(private readonly c: Context) {}
  save(
    append: AppendChange,
    aggregate: CompanyProfileChangeEntity,
  ): Promise<CompanyResourceWriteResult> {
    if (!CompanyProfileChangeEntity.isValid(aggregate)) {
      return Promise.resolve({
        kind: "invalid",
        error: new CompanyResourceValidationError("invalid_change"),
      })
    }

    return append(aggregate.entry)
  }
}
