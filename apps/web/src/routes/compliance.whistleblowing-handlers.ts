import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareWhistleblowingEmployee } from "@/api/http/prepare-whistleblowing-actor"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { WhistleblowingDesignationReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"

const factory = createFactory<HonoEnv>()

// @authorization authenticated - 在籍する人の本人なら権限なしに、受諾して解除していない担当者の氏名と受け持つ種類だけを返し、通報の中身にも件数にも触れない
export const GET = factory.createHandlers(verifyBearer, async (c) => {
  const actor = await prepareWhistleblowingEmployee(c)
  const designations = await new WhistleblowingDesignationReadAdapter(actor).effective()
  const entries = await openCompanyEmployeeDirectory({
    env: c.env,
    asOf: actor.today,
  }).findForEmployeeIds(
    designations.map((designation) => restoreWorkforceId("employee", designation.employee_id)),
  )
  if (entries instanceof Error)
    throw new HTTPException(503, { message: "employee_directory_unavailable" })
  const names = new Map(entries.map((entry) => [String(entry.id), entry.officialName]))
  return c.json({
    data: designations.map((designation) => ({
      designation_id: designation.id,
      employee_id: designation.employee_id,
      name: names.get(designation.employee_id) ?? null,
      kinds: designation.kinds,
      acknowledged_on: designation.acknowledged_on,
    })),
  })
})
