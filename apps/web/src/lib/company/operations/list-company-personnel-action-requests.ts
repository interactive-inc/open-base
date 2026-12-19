import { PersonnelActionRequestRecordAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-request-record.adapter"

/** 人事発令の申請台帳を読む公開境界。 */
export function listCompanyPersonnelActionRequests(
  c: ConstructorParameters<typeof PersonnelActionRequestRecordAdapter>[0],
  ...input: Parameters<PersonnelActionRequestRecordAdapter["list"]>
): ReturnType<PersonnelActionRequestRecordAdapter["list"]> {
  return new PersonnelActionRequestRecordAdapter(c).list(...input)
}
