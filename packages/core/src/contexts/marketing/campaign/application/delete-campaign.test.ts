import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { DeleteCampaign } from "@open-base/core/marketing/campaign/application/delete-campaign"
import { CampaignEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign.entity"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"
import { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"

const campaign = campaignOf()
const command = { id: campaign.id, expected_revision: 1 }
const unreferenced = { ...command, isReferenced: false }
type Result = Awaited<ReturnType<CampaignRepository["delete"]>>

function remove(
  state: {
    campaign?: ReturnType<typeof campaignOf> | null
    hasChildren?: boolean
    result?: Result
  } = {},
) {
  const deleted: unknown[] = []
  const found = state.campaign === undefined ? campaign : state.campaign
  const campaignRepository = repositoryFake(CampaignRepository, {
    find: async () => found && new CampaignEntity({ version: new CampaignChangeValue(found) }),
    hasChildren: async () => state.hasChildren ?? false,
    delete: async (target: { id: string }) => {
      deleted.push(target)
      return state.result ?? { id: target.id, deleted_revisions: 1 }
    },
  })
  return { deleted, useCase: new DeleteCampaign(unitContext, { campaignRepository }) }
}

test("読んだ最新の版で、キャンペーンを全ての版ごと消す", async () => {
  const { deleted, useCase } = remove()
  expect(await useCase.execute(unreferenced)).toEqual({ id: campaign.id, deleted_revisions: 1 })
  expect(deleted).toEqual([command])
})

test("無いもの、古い版、下にほかのキャンペーンを置いたもの、活動が指すものを、消す前に符号で分けて断る", async () => {
  for (const [state, type, code] of [
    [{ campaign: null }, NotFoundError, "campaign_not_found"],
    [
      { campaign: { ...campaign, expected_revision: 1 } },
      ConflictError,
      "campaign_revision_conflict",
    ],
    [{ hasChildren: true }, ConflictError, "campaign_referenced"],
  ] as const) {
    const { deleted, useCase } = remove(state)
    expect(await useCase.execute(unreferenced)).toMatchObject({ constructor: type, code })
    expect(deleted).toEqual([])
  }

  const { deleted, useCase } = remove()
  expect(await useCase.execute({ ...command, isReferenced: true })).toMatchObject({
    constructor: ConflictError,
    code: "campaign_referenced",
  })
  expect(deleted).toEqual([])
})

test("読んだ後に消えたか版が進んだキャンペーンを、保存の失敗から分ける", async () => {
  expect(
    await remove({ result: new NotFoundError("catalog_record_not_found") }).useCase.execute(
      unreferenced,
    ),
  ).toMatchObject({ constructor: NotFoundError, code: "campaign_not_found" })
  expect(
    await remove({ result: new ConflictError("catalog_revision_conflict") }).useCase.execute(
      unreferenced,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "campaign_revision_conflict" })
})
