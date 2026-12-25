import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordCampaign } from "@open-base/core/marketing/campaign/application/record-campaign"
import { CampaignEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign.entity"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"
import { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"

type Fields = ReturnType<typeof campaignOf>

const entityOf = (fields: Fields) =>
  new CampaignEntity({ version: new CampaignChangeValue(fields) })
const unchecked = { key: "key", isOwnerActive: false }

function record(
  state: {
    latest?: Fields
    replay?: Fields
    parent?: Fields
    isUnder?: boolean
    failure?: ConflictError
  } = {},
) {
  const saved: CampaignEntity[] = []
  const campaignRepository = repositoryFake(CampaignRepository, {
    load: async () => ({
      replay: state.replay ? entityOf(state.replay) : null,
      latest: state.latest ? entityOf(state.latest) : null,
    }),
    find: async () => (state.parent ? entityOf(state.parent) : null),
    isUnder: async () => state.isUnder ?? false,
    save: async (campaign: CampaignEntity) => {
      saved.push(campaign)
      return state.failure ?? { id: campaign.id, revision: campaign.revision }
    },
  })
  return { saved, useCase: new RecordCampaign(unitContext, { campaignRepository }) }
}

test("親は記録されていて、たどっても戻らないことを、決めるときと替えるときだけ確かめる", async () => {
  const parent = campaignOf()
  const campaign = campaignOf({ parent_id: parent.id })

  const missing = record()
  expect(await missing.useCase.execute({ ...campaign, ...unchecked })).toMatchObject({
    constructor: ConflictError,
    code: "campaign_parent_unavailable",
  })
  const looped = record({ parent, isUnder: true })
  expect(await looped.useCase.execute({ ...campaign, ...unchecked })).toMatchObject({
    constructor: ConflictError,
    code: "campaign_cycle",
  })
  expect([...missing.saved, ...looped.saved]).toEqual([])

  expect(await record({ parent }).useCase.execute({ ...campaign, ...unchecked })).toEqual({
    id: campaign.id,
    revision: 1,
  })
  const renamed = { ...campaign, ...unchecked, expected_revision: 1, name: "Summer calls" }
  expect(await record({ latest: campaign }).useCase.execute(renamed)).toEqual({
    id: campaign.id,
    revision: 2,
  })
})

test("保存と同時に親が戻る形になったら、循環として断る", async () => {
  const parent = campaignOf()
  const { useCase } = record({ parent, failure: new ConflictError("reference_unavailable") })
  expect(
    await useCase.execute({ ...campaignOf({ parent_id: parent.id }), ...unchecked }),
  ).toMatchObject({ constructor: ConflictError, code: "campaign_cycle" })
})

test("担当者は新しく指すときだけ在籍を確かめる", async () => {
  const campaign = campaignOf({ owner_employee_id: "employee-1" })
  expect(await record().useCase.execute({ ...campaign, ...unchecked })).toMatchObject({
    constructor: ConflictError,
    code: "campaign_owner_unavailable",
  })
  expect(
    await record({ latest: campaign }).useCase.execute({
      ...campaign,
      ...unchecked,
      expected_revision: 1,
      status: "finished",
    }),
  ).toEqual({ id: campaign.id, revision: 2 })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る", async () => {
  const campaign = campaignOf({ owner_employee_id: "employee-1" })
  const replayed = record({ replay: campaign })
  expect(await replayed.useCase.execute({ ...campaign, ...unchecked })).toEqual({
    id: campaign.id,
    revision: 1,
  })
  expect(
    await replayed.useCase.execute({ ...campaign, ...unchecked, status: "active" }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(replayed.saved).toEqual([])
})
