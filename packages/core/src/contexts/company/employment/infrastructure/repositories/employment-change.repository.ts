import type { CompanyResourceWriteResult } from "@/contexts/company/revision/interface/ports/company-resources"
import type { CompanyChangeValue } from "@/contexts/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/kernel/domain/errors"
import { EmploymentChangeEntity } from "@/contexts/company/employment/domain/entities/employment-change.entity"

type Context = Readonly<{
  append: (change: CompanyChangeValue) => Promise<CompanyResourceWriteResult>
}>

export class EmploymentChangeRepository {
  constructor(private readonly c: Context) {}
  save(aggregate: EmploymentChangeEntity): Promise<CompanyResourceWriteResult> {
    if (!EmploymentChangeEntity.isValid(aggregate))
      return Promise.resolve({
        kind: "invalid",
        error: new CompanyResourceValidationError("invalid_change"),
      })
    return this.c.append(aggregate.entry)
  }
}
