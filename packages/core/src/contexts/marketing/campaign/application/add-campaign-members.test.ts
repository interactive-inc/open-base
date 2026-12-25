import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AddCampaignMembers } from "@open-base/core/marketing/campaign/application/add-campaign-members"
import { CampaignEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign.entity"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"
import { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"
import { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"

const campaign = campaignOf()
type Addition = Parameters<CampaignMemberRepository["add"]>[0]

const memberOf = (extra: Partial<{ is_excluded: boolean; refuses_calls: boolean }> = {}) => ({
  type: "lead" as const,
  id: crypto.randomUUID(),
  is_excluded: false,
  refuses_calls: false,
  refuses_fax: false,
  cannot_receive_email: false,
  ...extra,
})

function add(
  state: {
    campaign?: ReturnType<typeof campaignOf> | null
    listed?: number
    failure?: NotFoundError
  } = {},
) {
  const added: Addition[] = []
  const found = state.campaign === undefined ? campaign : state.campaign
  const useCase = new AddCampaignMembers(unitContext, {
    campaignRepository: repositoryFake(CampaignRepository, {
      find: async () => found && new CampaignEntity({ version: new CampaignChangeValue(found) }),
    }),
    campaignMemberRepository: repositoryFake(CampaignMemberRepository, {
      add: async (addition: Addition) => {
        added.push(addition)
        return state.failure ?? addition.members.length - (state.listed ?? 0)
      },
    }),
  })
  const execute = (extra: Partial<Parameters<AddCampaignMembers["execute"]>[0]> = {}) =>
    useCase.execute({
      campaign_id: campaign.id,
      assignee_employee_id: null,
      members: [memberOf()],
      key: "key",
      areMembersKnown: true,
      isAssigneeActive: false,
      ...extra,
    })
  return { added, execute }
}

test("対象外の相手とこの手段で断った相手を足さず、足した数、もう居た数、足さなかった数を返す", async () => {
  const members = [
    memberOf(),
    memberOf(),
    memberOf({ is_excluded: true }),
    memberOf({ refuses_calls: true }),
  ]
  const { added, execute } = add({ listed: 1 })
  expect(await execute({ members })).toEqual({ added: 1, already_members: 1, skipped: 2 })
  expect(added[0]?.members).toEqual(members.slice(0, 2))
})

test("無いキャンペーン、記録の無い相手、在籍していない担当を、一人も足さずに断る", async () => {
  for (const [state, extra, type, code] of [
    [{ campaign: null }, {}, NotFoundError, "campaign_not_found"],
    [{}, { areMembersKnown: false }, ConflictError, "campaign_member_unavailable"],
    [{}, { assignee_employee_id: "employee-1" }, ConflictError, "campaign_assignee_unavailable"],
  ] as const) {
    const { added, execute } = add(state)
    expect(await execute(extra)).toMatchObject({ constructor: type, code })
    expect(added).toEqual([])
  }
})

test("読んだ後にキャンペーンが消えていれば、もう居た数として返さずに断る", async () => {
  const failure = new NotFoundError("campaign_not_found")
  expect(await add({ failure }).execute()).toBe(failure)
})
