import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ResolutionOfficerAdapter } from "@open-base/core/governance/resolution/infrastructure/adapters/resolution-officer.adapter"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadShareholderRevisionsOn } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-revisions-on"
import { writtenResolutionInputSchema } from "@/api/http/governance/written-resolution-input"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordWrittenResolution } from "@open-base/core/governance/resolution/application/record-written-resolution"
import { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"

/** 会議体。株主総会（shareholders）、取締役会（board）、監査役会（audit_board）。 */
const meetingBodySchema = z.enum(["shareholders", "board", "audit_board"])

const querySchema = z.strictObject({
  body: meetingBodySchema.optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、決議の省略の提案の最新の版を会議体で絞って、固定した対象者の版とともに返し、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("resolution:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const writtenResolutionRepository = new WrittenResolutionRepository(context)
    const data = await writtenResolutionRepository.list({ ...query, history: false })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主総会と取締役会の参照と記録の権限を検査し、決議の省略の提案の版を、対象者と監査役と提案した人をCompanyの取締役と監査役の任期の提案した日の版で固定して足し、対象者と監査役の同じ人物を二度数えず、取締役会の提案は提案した日に有効な定款の定めを求め、意思表示が記録された提案は取り下げだけを許す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", writtenResolutionInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("resolution:write", "resolution:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const shareholderIds = [command.proposer, ...command.targets].flatMap((it) =>
      it.kind === "shareholder" ? [it.shareholder_id] : [],
    )
    if (shareholderIds.length > 0) {
      requireReadableFeature(c, actor, {
        key: "shareholder",
        message: "shareholder_reference_forbidden",
      })
    }

    const context = withRevisionAccess(c, actor)
    const shareholderRevisions = await new ReadShareholderRevisionsOn(context).execute({
      ids: shareholderIds,
      on: command.proposed_on,
    })
    const officerAdapter = new ResolutionOfficerAdapter(context)
    const proposalsRepository = new WrittenResolutionRepository(context)
    const consentsRepository = new WrittenConsentRepository(context)
    const articlesRepository = new ResolutionArticlesRepository(context)
    const recordWrittenResolution = new RecordWrittenResolution(context, {
      proposalsRepository,
      consentsRepository,
      articlesRepository,
      officerAdapter,
    })
    const result = await recordWrittenResolution.execute({
      ...command,
      key: key.data,
      today,
      shareholderRevisions,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
