import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { RecordOrganizationNote } from "@open-base/core/external/organization/application/record-organization-note"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import { OrganizationNoteRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-note.repository"

const params = z.strictObject({ organization: z.uuid().lowercase() })
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    department_id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と社外の組織とメモの参照権限を検査し、本文を返す前に読んだメモの識別子と版だけを監査に残し、記録できなければ返さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("organization:note:read", "organization:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const { organization } = c.req.valid("param")
    const query = c.req.valid("query")
    const organizationNoteRepository = new OrganizationNoteRepository(context)
    const data = await organizationNoteRepository.list(organization, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と社外の組織の参照、メモの参照と変更の権限を検査し、対象の組織と部署を確かめ、本文を監査に入れずに識別子と版だけを残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", OrganizationChangeValue.organizationNoteCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.organization_id !== c.req.valid("param").organization) {
      throw new HTTPException(400, { message: "organization_mismatch" })
    }
    const actor = await c.var.requireEmployedActor(
      "organization:note:write",
      "organization:read",
      "organization:note:read",
    )
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const organizationsRepository = new OrganizationRepository(context)
    const departmentsRepository = new OrganizationDepartmentRepository(context)
    const notesRepository = new OrganizationNoteRepository(context)
    const recordOrganizationNote = new RecordOrganizationNote(context, {
      organizationsRepository,
      departmentsRepository,
      notesRepository,
    })
    const result = await recordOrganizationNote.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
