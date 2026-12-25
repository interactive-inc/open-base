import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordCampaignMember } from "@open-base/core/marketing/campaign/application/record-campaign-member"
import { CampaignMemberEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign-member.entity"
import { CampaignMemberChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-member-change.value"
import { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"

type Fields = ConstructorParameters<typeof CampaignMemberChangeValue>[0]

const listed: Fields = {
  campaign_id: crypto.randomUUID(),
  type: "person",
  id: crypto.randomUUID(),
  expected_revision: 0,
  status: "pending",
  responded_on: null,
  assignee_employee_id: "employee-1",
}
const command = {
  ...listed,
  expected_revision: 1,
  status: "working" as const,
  key: "key",
  isAssigneeActive: false,
}

/** 名簿に居る一人を持つ。`isReplay` は、その行が同じ冪等キーの依頼で保存したものであることを表す。 */
function record(state: { listed?: Fields; isReplay?: boolean }) {
  const saved: CampaignMemberEntity[] = []
  const latest =
    state.listed &&
    new CampaignMemberEntity({ version: new CampaignMemberChangeValue(state.listed) })
  const campaignMemberRepository = repositoryFake(CampaignMemberRepository, {
    load: async () =>
      latest === undefined
        ? { replay: null, latest: null }
        : { replay: state.isReplay ? latest : null, latest },
    save: async (member: CampaignMemberEntity) => {
      saved.push(member)
      return { revision: member.revision }
    },
  })
  return { saved, useCase: new RecordCampaignMember(unitContext, { campaignMemberRepository }) }
}

test("退職した担当のままでも状態を直せ、担当を替えるときだけ在籍を確かめる", async () => {
  const { saved, useCase } = record({ listed })
  expect(await useCase.execute(command)).toEqual({ revision: 2 })
  expect(await useCase.execute({ ...command, assignee_employee_id: "employee-2" })).toMatchObject({
    constructor: ConflictError,
    code: "campaign_assignee_unavailable",
  })
  expect(saved.map((member) => member.version.status)).toEqual(["working"])
})

test("名簿に居ない相手と、読んだ後に直された相手を断る", async () => {
  expect(await record({}).useCase.execute(command)).toMatchObject({
    constructor: NotFoundError,
    code: "campaign_member_not_found",
  })
  expect(
    await record({ listed: { ...listed, expected_revision: 1 } }).useCase.execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "campaign_member_revision_conflict" })
})

test("最後に直した依頼の再送は今の番号を返し、内容が違えば断る", async () => {
  const { saved, useCase } = record({
    listed: { ...listed, expected_revision: 1, status: "working" },
    isReplay: true,
  })
  expect(await useCase.execute(command)).toEqual({ revision: 2 })
  expect(await useCase.execute({ ...command, status: "done" })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(saved).toEqual([])
})
