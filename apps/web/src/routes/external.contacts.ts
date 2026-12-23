import { contactInputSchema } from "@/api/http/external/contact-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsKnownAffiliation } from "@open-base/core/external/affiliation/interface/queries/read-known-affiliation"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { ReadDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import { RecordContact } from "@open-base/core/external/contact/application/record-contact"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"

const uuid = z.uuid().lowercase().optional()
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    search: z.string().trim().min(1).max(200).optional(),
    person_id: uuid,
    affiliation_id: uuid,
    organization_id: uuid,
    department_id: uuid,
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)
  .refine(
    (query) =>
      [query.person_id, query.affiliation_id, query.organization_id].filter(Boolean).length <= 1 &&
      (query.department_id === undefined || query.organization_id !== undefined),
    "choose one owner",
  )

type OwnerFilter =
  | { type: "person"; person_id: string }
  | { type: "affiliation"; affiliation_id: string }
  | { type: "organization"; organization_id: string }
  | { type: "department"; organization_id: string; department_id: string }

/** 一覧の持ち主の指定。部署は組織と一緒に指定する。 */
function ownerOf(query: z.infer<typeof querySchema>): OwnerFilter | undefined {
  if (query.person_id) {
    return { type: "person", person_id: query.person_id }
  }
  if (query.affiliation_id) {
    return { type: "affiliation", affiliation_id: query.affiliation_id }
  }
  if (query.organization_id && query.department_id) {
    return {
      type: "department",
      organization_id: query.organization_id,
      department_id: query.department_id,
    }
  }
  if (query.organization_id) {
    return { type: "organization", organization_id: query.organization_id }
  }
  return undefined
}

// @authorization permission - 在籍と連絡先、人物、組織、所属の参照権限を検査し、読んだ連絡先の識別子と版だけを監査に残し、アドレス、番号、検索語は残さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "contact:read",
      "person:read",
      "organization:read",
      "affiliation:read",
    )
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const contactRepository = new ContactRepository(context)
    const data = await contactRepository.list({
      id: query.id,
      search: query.search,
      history: query.history,
      offset: query.offset,
      limit: query.limit,
      owner: ownerOf(query),
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と連絡先の変更、人物、組織、所属の参照権限を検査し、最初の版では持ち主が記録されていることを確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", contactInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "contact:write",
      "contact:read",
      "person:read",
      "organization:read",
      "affiliation:read",
    )
    const context = withRevisionAccess(c, actor)
    const contactsRepository = new ContactRepository(context)
    const recordContact = new RecordContact(context, {
      contactsRepository,
      isKnownPerson: new IsKnownPerson(context),
      isKnownAffiliation: new IsKnownAffiliation(context),
      isKnownOrganization: new IsKnownOrganization(context),
      readDepartmentPeriods: new ReadDepartmentPeriods(context),
    })
    const result = await recordContact.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
