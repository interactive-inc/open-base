import type { DirectPersonnelActionCommand } from "@open-base/core/company/personnel/domain/values/direct-personnel-action-command.value"
import type { PersonnelActionProjection } from "@open-base/core/company/personnel/domain/values/personnel-action-projection.value"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"
import type { PersonnelReferencesValue } from "@open-base/core/company/personnel/domain/values/personnel-references.value"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"

/** 検証を終えて保存を待つ人事発令。 */
export type ConfirmedPersonnelAction = Readonly<{
  command: DirectPersonnelActionCommand
  action: PersonnelActionRecord
  projection: PersonnelActionProjection
  references: PersonnelReferencesValue
  businessDate: string
  revisions: Readonly<{
    companyRevision: number
    employeeRevision: number
    organizationRevision: number
  }>
  /** 会社の台帳に足す変更。台帳を変えない発令では null。 */
  change: CompanyChangeValue | null
}>
