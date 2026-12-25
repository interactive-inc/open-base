import type { EmployeeHistoryEntity } from "@open-base/core/company/personnel/domain/entities/employee-history.entity"
import type { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"

/** 人事発令を今の履歴に当てた結果。 */
export type PersonnelActionProjection = Readonly<{
  before: EmployeeHistoryEntity
  after: EmployeeHistoryEntity
  summary: PersonnelActionSummaryValue["detail"]
}>
