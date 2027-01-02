import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingEmployee } from "@/api/http/compliance/require-whistleblowing-employee"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { WhistleblowingDesignationReadAdapter } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"

// @authorization authenticated - 在籍する人の本人なら権限なしに、受諾して解除していない担当者の氏名と受け持つ種類だけを返し、通報の中身にも件数にも触れない
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const actor = await requireWhistleblowingEmployee(c)
  const whistleblowingDesignationReadAdapter = new WhistleblowingDesignationReadAdapter(c)
  const designations = await whistleblowingDesignationReadAdapter.effective()
  const openCompanyEmployeeDirectory = new CompanyEmployeeDirectory(c)
  const entries = await openCompanyEmployeeDirectory.findForEmployeeIds(
    designations.map((designation) => WorkforceIdValue.restore("employee", designation.employeeId)),
    actor.today,
  )
  if (entries instanceof Error) {
    throw new HTTPException(503, { message: "employee_directory_unavailable" })
  }
  const names = new Map(entries.map((entry) => [String(entry.id), entry.officialName]))
  return c.json({
    data: designations.map((designation) => ({
      designation_id: designation.id,
      employee_id: designation.employeeId,
      name: names.get(designation.employeeId) ?? null,
      kinds: designation.kinds,
      acknowledged_on: designation.acknowledgedOn,
    })),
  })
})
