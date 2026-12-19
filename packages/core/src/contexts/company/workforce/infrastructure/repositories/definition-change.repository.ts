import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/interface/ports/company-resources"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { DefinitionChangeEntity } from "@open-base/core/company/workforce/domain/entities/definition-change.entity"

type Context = Readonly<{
  append: (change: CompanyChangeValue) => Promise<CompanyResourceWriteResult>
}>

export class DefinitionChangeRepository {
  constructor(private readonly c: Context) {}
  save(aggregate: DefinitionChangeEntity): Promise<CompanyResourceWriteResult> {
    if (!DefinitionChangeEntity.isValid(aggregate))
      return Promise.resolve({
        kind: "invalid",
        error: new CompanyResourceValidationError("invalid_change"),
      })
    return this.c.append(aggregate.entry)
  }
}
