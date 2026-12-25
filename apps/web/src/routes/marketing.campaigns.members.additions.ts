import { campaignMemberAdditionSchema } from "@/api/http/marketing/campaign-member-addition"
import { readMemberRefusals } from "@/api/http/marketing/read-member-refusals"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { AreKnownPeople } from "@open-base/core/external/person/interface/queries/are-known-people"
import { AddCampaignMembers } from "@open-base/core/marketing/campaign/application/add-campaign-members"
import { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"
import { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import { ReadLeadRefusals } from "@open-base/core/marketing/lead/interface/queries/read-lead-refusals"

// @authorization permission - 在籍とキャンペーンの参照と変更の権限を検査し、足す相手の種類ごとにその台帳の参照権限も求める。足した数、もう居た数、足さなかった数だけを返し、誰が断っているかは返さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", campaignMemberAdditionSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("campaign:write", "campaign:read")
    const named = command.members ?? []
    const people = named.filter((member) => member.type === "person").map((member) => member.id)
    if (command.leads !== undefined || named.length > people.length) {
      requireReadableFeature(c, actor, { key: "lead", message: "lead_reference_forbidden" })
    }
    if (people.length > 0) {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
    }
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const { unassigned, ...filter } = command.leads ?? {}
    const members =
      command.leads === undefined
        ? await readMemberRefusals(context, named, today)
        : (
            await new ReadLeadRefusals(context).execute({
              ...filter,
              owner_employee_id: unassigned ? null : filter.owner_employee_id,
            })
          ).map((lead) => ({
            type: "lead" as const,
            id: lead.id,
            isExcluded: lead.is_excluded,
            refusesCalls: lead.refuses_calls,
            refusesEmail: lead.refuses_email,
          }))
    const campaignRepository = new CampaignRepository(context)
    const campaignMemberRepository = new CampaignMemberRepository(context)
    const addCampaignMembers = new AddCampaignMembers(context, {
      campaignRepository,
      campaignMemberRepository,
    })
    const result = await addCampaignMembers.execute({
      campaign_id: command.campaign_id,
      assignee_employee_id: command.assignee_employee_id,
      members,
      key: key.data,
      areMembersKnown:
        command.leads !== undefined ||
        (members.length === new Set(named.map((member) => `${member.type}:${member.id}`)).size &&
          (await new AreKnownPeople(context).execute({ ids: people }))),
      isAssigneeActive:
        command.assignee_employee_id !== null &&
        (await c.var.employees.allActiveOn([command.assignee_employee_id], today)),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
