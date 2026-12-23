import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQueryShape } from "@/api/http/catalog-query.schema"
import { CommitteeRetentionRule } from "@open-base/core/safety/committee/lib/retention/committee-retention.rule"
import { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import { committeeMeetingInputSchema } from "@/api/http/safety/committee-input"
import { RecordCommitteeMeeting } from "@open-base/core/safety/committee/application/record-committee-meeting"
import { CommitteeMeetingRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee-meeting.repository"

/** 記録の識別子と委員会で絞る。本文では検索しない。 */
const querySchema = z
  .strictObject({
    id: catalogQueryShape.id,
    committee_id: z.uuid().lowercase().optional(),
    history: catalogQueryShape.history,
    offset: catalogQueryShape.offset,
    limit: catalogQueryShape.limit,
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と委員会の記録の参照権限を検査し、開催の記録を返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("committee:read")
    const context = withRevisionAccess(c, actor)
    const committeeMeetingRepository = new CommitteeMeetingRepository(context)
    const query = c.req.valid("query")
    const rows = await committeeMeetingRepository.list({
      id: query.id,
      committeeId: query.committee_id,
      history: query.history,
      offset: query.offset,
      limit: query.limit,
    })
    const data = rows.map((row) => ({
      ...row,
      /** 議事の記録を保存する最後の日。 */
      retain_until: CommitteeRetentionRule.committeeMeetingRetainUntil(row.recorded_on),
    }))
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と委員会の記録の変更権限を検査し、解散していない委員会の委員が出席した開催として版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", committeeMeetingInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("committee:write", "committee:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const committeeRepository = new CommitteeRepository(context)
    const committeeMeetingRepository = new CommitteeMeetingRepository(context)
    const recordCommitteeMeeting = new RecordCommitteeMeeting(context, {
      committeesRepository: committeeRepository,
      meetingsRepository: committeeMeetingRepository,
    })
    const result = await recordCommitteeMeeting.execute({
      ...command,
      key: key.data,
      context: { today },
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
