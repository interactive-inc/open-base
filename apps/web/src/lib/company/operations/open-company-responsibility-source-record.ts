import { ResponsibilitySourceRecordAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/responsibility-source-record.adapter"

export type CompanyResponsibilitySourceRecords = Pick<
  ResponsibilitySourceRecordAdapter,
  "prepareAdoption" | "listAdoptedSources" | "findCutover" | "prepareCutover"
>

/** 業務が採用した責任の出所と切替を記録する公開境界。 */
export function openCompanyResponsibilitySourceRecords(
  c: ConstructorParameters<typeof ResponsibilitySourceRecordAdapter>[0],
): CompanyResponsibilitySourceRecords {
  return new ResponsibilitySourceRecordAdapter(c)
}
