import type { CompanyResourceWriteResult } from "@/contexts/company/revision/interface/ports/company-resources"
import type { CompanyChangeValue } from "@/contexts/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/kernel/domain/errors"
import { EmployeeChangeEntity } from "@/contexts/company/workforce/domain/entities/employee-change.entity"

type Context = Readonly<{
  append: (change: CompanyChangeValue) => Promise<CompanyResourceWriteResult>
}>

export class EmployeeChangeRepository {
  constructor(private readonly c: Context) {}
  save(aggregate: EmployeeChangeEntity): Promise<CompanyResourceWriteResult> {
    if (!EmployeeChangeEntity.isValid(aggregate))
      return Promise.resolve({
        kind: "invalid",
        error: new CompanyResourceValidationError("invalid_change"),
      })
    return this.c.append(aggregate.entry)
  }
}
