import { leadInputSchema } from "@/api/http/marketing/lead-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { recordIdsSchema } from "@/api/http/record-ids.schema"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RecordLead } from "@open-base/core/marketing/lead/application/record-lead"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"

const text = z.string().trim().min(1).optional()
const count = z.coerce.number().int().min(0).optional()

const id = z.uuid().lowercase()

const querySchema = catalogQuerySchema
  .safeExtend({
    /** 繰り返すと、そのどれかのリードを返す。名簿や活動が指すリードを、一度に読む。 */
    ids: recordIdsSchema.optional(),
    /** 前の応答の `next_after`。この識別子より後のリードを返す。 */
    after: id.optional(),
    phone: text,
    fax: text,
    email: text,
    organization_id: id.optional(),
    person_id: id.optional(),
    duplicate_of_id: id.optional(),
    owner_employee_id: text,
    /** 担当が決まっていないリードだけを返す。 */
    unassigned: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    status: z.enum(["new", "working", "nurturing", "excluded", "converted"]).optional(),
    source: text,
    region: text,
    industry: text,
    min_employee_count: count,
    max_employee_count: count,
    acquired_from: z.iso.date().optional(),
    acquired_until: z.iso.date().optional(),
  })
  .refine((query) => !query.unassigned || query.owner_employee_id === undefined)
  // 一覧の続きは識別子で、一件の履歴の続きは件数で読む。
  .refine((query) => (query.history ? query.after === undefined : query.offset === 0))

// @authorization permission - 在籍とリードの参照権限を検査し、読んだリードの識別子と版だけを監査に残し、氏名、番号、アドレス、検索語は残さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("lead:read")
    const leadRepository = new LeadRepository(withRevisionAccess(c, actor))
    const query = c.req.valid("query")
    const data = await leadRepository.list({
      ...query,
      owner_employee_id: query.unassigned ? null : query.owner_employee_id,
    })
    const last = data.length === query.limit ? data.at(-1) : undefined
    return c.json({
      data,
      next_after: last && !query.history ? last.record_id : null,
      next_offset: last && query.history ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍とリードの変更権限を検査し、担当者の在籍と、指す組織と人物が記録されていることをそれぞれの参照権限で確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", leadInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("lead:write", "lead:read")
    if (command.organization_id !== null) {
      requireReadableFeature(c, actor, {
        key: "organization",
        message: "organization_reference_forbidden",
      })
    }
    if (command.person_id !== null) {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
    }
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const leadRepository = new LeadRepository(context)
    const recordLead = new RecordLead(context, { leadRepository })
    const result = await recordLead.execute({
      ...command,
      key: key.data,
      isOwnerActive:
        command.owner_employee_id !== null &&
        (await c.var.employees.allActiveOn([command.owner_employee_id], today)),
      isOrganizationKnown:
        command.organization_id !== null &&
        (await new IsKnownOrganization(context).execute({ id: command.organization_id })),
      isPersonKnown:
        command.person_id !== null &&
        (await new IsKnownPerson(context).execute({ id: command.person_id })),
      today,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
