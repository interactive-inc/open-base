import type { CompanyEmployeeDirectoryEntry } from "@open-base/core/company/workforce/domain/values/employee-directory-entry.value"

export function toProcedureApplicant(applicant: CompanyEmployeeDirectoryEntry) {
  return {
    employeeId: applicant.id,
    employeeCode: applicant.employeeCode,
    employmentStatus: applicant.employment?.status ?? null,
    organizationUnitId: applicant.primaryAssignment?.organizationUnitId ?? null,
    organizationUnitCode: applicant.primaryAssignment?.organizationUnitCode ?? null,
    organizationUnitName: applicant.primaryAssignment?.organizationUnitName ?? null,
    positionTitle: applicant.primaryAssignment?.positionTitle ?? null,
  }
}
