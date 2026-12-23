import { inquiryLinkInputSchema } from "@/api/http/support/inquiry-link-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadOrganizationCorporateNumber } from "@open-base/core/external/organization/interface/queries/read-organization-corporate-number"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"
import { RecordInquiryLink } from "@open-base/core/support/inquiry/application/record-inquiry-link"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryLinkRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-link.repository"

const isInquiryVisibleService = new IsInquiryVisibleService()

const params = z.strictObject({ inquiry: z.uuid().lowercase() })
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と問い合わせの参照権限を検査し、引き上げた事案は引き上げた事案の参照権限が無ければ無いものとし、読んだ結び付けの識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inquiry:read")
    const context = withRevisionAccess(c, actor)
    const { inquiry } = c.req.valid("param")
    const query = c.req.valid("query")
    const inquiryRepository = new InquiryRepository(context)
    const state = await inquiryRepository.readState(inquiry)
    if (
      !isInquiryVisibleService.isInquiryVisible(
        state,
        actor.permissionKeys.has("inquiry:escalated:read"),
      )
    ) {
      throw new HTTPException(404, { message: "inquiry_not_found" })
    }
    const inquiryLinkRepository = new InquiryLinkRepository(context)
    const data = await inquiryLinkRepository.list(inquiry, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と問い合わせの参照と結び付けの権限、結び付け先の参照権限を検査し、確定を人の本人の確認か法人番号の一致に限る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", inquiryLinkInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.inquiry_id !== c.req.valid("param").inquiry) {
      throw new HTTPException(400, { message: "inquiry_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("inquiry:link", "inquiry:read")
    requireReadableFeature(c, actor, {
      key: command.target.type,
      message: `${command.target.type}_reference_forbidden`,
    })
    const context = withRevisionAccess(c, actor)
    const inquiriesRepository = new InquiryRepository(context)
    const linksRepository = new InquiryLinkRepository(context)
    const recordInquiryLink = new RecordInquiryLink(context, {
      inquiriesRepository,
      linksRepository,
    })
    const result = await recordInquiryLink.execute({
      ...command,
      key: key.data,
      canReadEscalated: actor.permissionKeys.has("inquiry:escalated:read"),
      confirmedByHuman: c.var.resolveOperationPrincipal() === "human",
      isKnownPerson:
        command.target.type === "person" &&
        (await new IsKnownPerson(context).execute({ id: command.target.person_id })),
      organization:
        command.target.type === "organization"
          ? await new ReadOrganizationCorporateNumber(context).execute({
              id: command.target.organization_id,
            })
          : null,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
