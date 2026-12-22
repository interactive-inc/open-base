import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteLicenseAssignment } from "@open-base/core/asset/license/application/delete-license-assignment"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

const params = z.strictObject({ assignment: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍とソフトウェアの契約の変更権限を検査し、割当を回収の版も含めて読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("license:write", "license:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { assignment: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const licenseAssignmentRepository = new LicenseAssignmentRepository(context)
    const deleteLicenseAssignment = new DeleteLicenseAssignment(context, {
      licenseAssignmentRepository,
    })
    const result = await deleteLicenseAssignment.execute({
      id,
      expected_revision,
    })
    if (result === "license_assignment_unavailable")
      throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
