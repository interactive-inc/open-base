import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  organizationFailure,
  prepareOrganizationActor,
} from "@/api/http/prepare-organization-actor"
import { deleteOrganizationDepartment } from "@open-base/core/external/organization/application/delete-organization-department"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({
  organization: z.uuid().lowercase(),
  department: z.uuid().lowercase(),
})
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の組織の参照と変更の権限を検査し、その組織の部署だけを読んだ最新の版で全ての版ごと消す。別の部署の親か統合先、メモ、所属、連絡先からの参照が残れば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareOrganizationActor(c, "organization:write")
    const { organization, department } = c.req.valid("param")
    const result = await deleteOrganizationDepartment(
      { departments: new OrganizationDepartmentRepository(actor) },
      { id: department, ...c.req.valid("query") },
      organization,
      actor.departmentDeletion,
    )
    if (typeof result === "string") organizationFailure(result)
    return c.json(result)
  },
)
