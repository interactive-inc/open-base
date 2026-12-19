import { companyEmployeeDirectorySql } from "@/contexts/company/workforce/infrastructure/adapters/employee/lib/company-employee-directory-sql"

/** 会社の営業日を ?1 に束縛する。名簿の閲覧資格と会社範囲は呼出側で検査する。 */
export function activeEmployeeNames() {
  return (
    companyEmployeeDirectorySql() +
    `, app_directory AS (
 SELECT binding.organization_id, employee.id, employee.official_name
 FROM current_employees employee
 JOIN current_employment job ON job.employee_id=employee.id AND job.is_valid=1 AND job.status='ACTIVE'
 JOIN company_workforce_resource_bindings binding ON binding.employee_id=employee.id AND binding.resource_type='employee'
 ) `
  )
}
