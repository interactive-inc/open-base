import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/interface/ports/company-resources"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { OfficerChangeEntity } from "@open-base/core/company/officer/domain/entities/officer-change.entity"

type Context = Readonly<{
  append: (change: CompanyChangeValue) => Promise<CompanyResourceWriteResult>
}>

/** 役員等の任期の変更を、Companyの資源の版として会社版と同じバッチで保存する。 */
export class OfficerChangeRepository {
  constructor(private readonly c: Context) {}

  save(aggregate: OfficerChangeEntity): Promise<CompanyResourceWriteResult> {
    if (!OfficerChangeEntity.isValid(aggregate))
      return Promise.resolve({
        kind: "invalid",
        error: new CompanyResourceValidationError("invalid_change"),
      })
    return this.c.append(aggregate.entry)
  }
}
