import { checkCampaignEmail } from "@/api/http/marketing/check-campaign-email"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { campaignMemberInputSchema } from "@/api/http/marketing/campaign-member-input"
import { readMemberRefusals } from "@/api/http/marketing/read-member-refusals"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordCampaignMember } from "@open-base/core/marketing/campaign/application/record-campaign-member"
import { CampaignChannelValue } from "@open-base/core/marketing/campaign/domain/values/campaign-channel.value"
import { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"

const querySchema = z
  .strictObject({
    email_record_id: z.uuid().lowercase().optional(),
    email_revision: z.coerce.number().int().positive().optional(),
    campaign_id: z.uuid().lowercase().optional(),
    /** `種類:ID`。この相手が入っているキャンペーンを読む。 */
    member: z
      .string()
      .transform((value) => {
        const matched = /^([a-z]+):(.+)$/.exec(value)
        return { type: matched?.[1], id: matched?.[2] }
      })
      .pipe(z.strictObject({ type: z.enum(["lead", "person"]), id: z.uuid().lowercase() }))
      .optional(),
    status: z.enum(["pending", "working", "done"]).optional(),
    assignee_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    /** 飛ばす行も読むので、奥は状態と担当で絞って読む。 */
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine(
    (query) =>
      (query.email_record_id === undefined && query.email_revision === undefined) ||
      Boolean(query.email_record_id && query.email_revision && query.campaign_id && query.member),
  )
  .refine(
    (query) => query.campaign_id !== undefined || query.member !== undefined,
    "campaign_id or member required",
  )

// @authorization permission - 在籍とキャンペーンの参照権限を検査する。宛先照合は両台帳と持ち主の参照権限も必要。名前、アドレス、断った理由は返さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const checks = ["lead", "contact", "person", "organization", "affiliation"] as const
    const actor = await c.var.requireEmployedActor(
      "campaign:read",
      ...(query.email_record_id ? checks.map((key) => key + ":read") : []),
    )
    if (query.email_record_id) {
      for (const key of checks) {
        requireReadableFeature(c, actor, { key, message: "campaign_email_forbidden" })
      }
    }
    const context = withRevisionAccess(c, actor)
    const campaignMemberRepository = new CampaignMemberRepository(context)
    const members = await campaignMemberRepository.list(query)
    const today = c.var.businessDateOf(actor.now.toISOString())
    if (query.email_record_id && query.email_revision) {
      const member = members[0]
      const email = member
        ? await checkCampaignEmail(
            context,
            member,
            query.email_record_id,
            query.email_revision,
            today,
          )
        : null
      const basis = email?.email_basis
      await actor.disclose(
        "campaign_email",
        basis ? [{ id: basis.id, revision: basis.revision }] : [],
      )
      return c.json({
        data: members.map(({ channel: _channel, ...entry }) => ({
          ...entry,
          is_reachable: Boolean(basis),
          ...email,
          checked_on: today,
        })),
        next_offset: null,
      })
    }
    const refusals = new Map(
      (await readMemberRefusals(context, members, today)).map((refusal) => [
        `${refusal.type}:${refusal.id}`,
        refusal,
      ]),
    )
    return c.json({
      data: members.map(({ channel, ...member }) => {
        const refusal = refusals.get(`${member.type}:${member.id}`)
        const reachable =
          refusal !== undefined && new CampaignChannelValue({ name: channel }).accepts(refusal)
        return {
          ...member,
          is_reachable: reachable,
        }
      }),
      next_offset: members.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍とキャンペーンの参照と変更の権限を検査し、担当の在籍を確かめる。名簿に居る相手だけを直し、相手の記録は読まない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", campaignMemberInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("campaign:write", "campaign:read")
    const context = withRevisionAccess(c, actor)
    const campaignMemberRepository = new CampaignMemberRepository(context)
    const recordCampaignMember = new RecordCampaignMember(context, { campaignMemberRepository })
    const result = await recordCampaignMember.execute({
      ...command,
      key: key.data,
      isAssigneeActive:
        command.assignee_employee_id !== null &&
        (await c.var.employees.allActiveOn(
          [command.assignee_employee_id],
          c.var.businessDateOf(actor.now.toISOString()),
        )),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
