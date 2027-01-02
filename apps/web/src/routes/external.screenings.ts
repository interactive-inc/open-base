import { IsPartyCleared } from "@open-base/core/external/screening/interface/queries/is-party-cleared"
import { screeningInputSchema } from "@/api/http/external/screening-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RecordScreening } from "@open-base/core/external/screening/application/record-screening"
import { ScreeningRepository } from "@open-base/core/external/screening/infrastructure/repositories/screening.repository"

const uuid = z.uuid().lowercase().optional()
const querySchema = z
  .strictObject({
    id: uuid,
    organization_id: uuid,
    person_id: uuid,
    status: z.enum(["requested", "completed", "cancelled"]).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)
  .refine(
    (query) => query.organization_id === undefined || query.person_id === undefined,
    "choose one subject",
  )

// @authorization permission - 在籍と確認の参照権限を検査し、相手と状態で絞り、読んだ識別子と版だけを監査に残す。依頼の権限だけでは読ませない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("screening:read")
    const query = c.req.valid("query")
    const context = withRevisionAccess(c, actor)
    const screeningRepository = new ScreeningRepository(context)
    const id = query.organization_id ?? query.person_id
    const clearance =
      id && !query.history
        ? await new IsPartyCleared(context).review({
            id,
            type: query.organization_id ? "organization" : "person",
            on: c.var.businessDateOf(actor.now.toISOString()),
          })
        : undefined
    const data = await screeningRepository.list(query)
    return c.json({
      data,
      clearance,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍を検査し、最初の版の依頼には依頼の権限を、ほかの版には変更権限と参照権限を求める。最初の版では相手の組織か人物の機能と参照権限を検査して、相手が記録されていることを確かめる。結果はどの応答でも返さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", screeningInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor =
      command.expected_revision === 0 && command.status === "requested"
        ? await c.var.requireEmployedActor("screening:request")
        : await c.var.requireEmployedActor("screening:write", "screening:read")
    // 相手は最初の版から変えないので、相手を読む権限は最初の版だけに求める。
    if (command.expected_revision === 0) {
      requireReadableFeature(c, actor, {
        key: command.subject.type,
        message: "screening_subject_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const isKnownSubject =
      command.subject.type === "organization"
        ? new IsKnownOrganization(context)
        : new IsKnownPerson(context)
    const screeningRepository = new ScreeningRepository(context)
    const recordScreening = new RecordScreening(context, { screeningRepository })
    const result = await recordScreening.execute({
      ...command,
      key: key.data,
      today: c.var.businessDateOf(actor.now.toISOString()),
      isSubjectKnown:
        command.expected_revision === 0 &&
        (await isKnownSubject.execute({ id: command.subject.id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
