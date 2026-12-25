import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { CompanyEmployeeProfileSql } from "@open-base/core/company/workforce/interface/queries/company-employee-profile-sql"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { expect, test } from "vitest"

async function profile(database: D1Database, employeeId: string) {
  return toD1Statement(
    database,
    sql`${new CompanyEmployeeProfileSql().execute({ businessDate: "2030-06-01" })}
       SELECT official_name, employee_code, email, phone FROM employee_profiles WHERE id = ${employeeId}`,
  ).first<Record<string, string | null>>()
}

test("従業員の表の列が食い違っても、台帳の値を返す", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  const published = await profile(f.database, f.creator.employeeId)
  await f.database
    .prepare("UPDATE company_employees SET name = 'Stale Table Name' WHERE id = ?1")
    .bind(f.creator.employeeId)
    .run()

  expect(published?.official_name).toMatch(/\S/)
  expect(await profile(f.database, f.creator.employeeId)).toEqual(published)
})
