import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyEmployeeDirectoryReadAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/employee-directory-read.adapter"

/** 業務 context が使う、従業員名簿の読取の口。 */
export type CompanyEmployeeDirectory = Readonly<{
  findById: CompanyEmployeeDirectoryReadAdapter["findById"]
  findByCode: CompanyEmployeeDirectoryReadAdapter["findByCode"]
  findForEmployeeIds: CompanyEmployeeDirectoryReadAdapter["findForEmployeeIds"]
  findForAccountIds: CompanyEmployeeDirectoryReadAdapter["findForAccountIds"]
  list: CompanyEmployeeDirectoryReadAdapter["list"]
}>

/** 指定の暦日または会社営業日の期間履歴で、従業員名簿を読む口を開く公開境界。 */
export const OpenCompanyEmployeeDirectory: new (c: Context) => CompanyEmployeeDirectory =
  CompanyEmployeeDirectoryReadAdapter
