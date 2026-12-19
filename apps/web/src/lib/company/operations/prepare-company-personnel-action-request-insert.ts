import { PersonnelActionRequestRecordAdapter } from "@/contexts/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-request-record.adapter"

/** 人事発令の申請を台帳へ記録する文を用意する公開境界。 */
export function prepareCompanyPersonnelActionRequestInsert(
  c: ConstructorParameters<typeof PersonnelActionRequestRecordAdapter>[0],
  ...input: Parameters<PersonnelActionRequestRecordAdapter["prepareInsert"]>
): ReturnType<PersonnelActionRequestRecordAdapter["prepareInsert"]> {
  return new PersonnelActionRequestRecordAdapter(c).prepareInsert(...input)
}
