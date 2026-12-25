import { expect, test } from "vitest"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"

test("期間の片方だけでも受け付け、逆の期間と自分を親にする版を断る", () => {
  for (const extra of [
    { starts_on: "2027-04-01" },
    { ends_on: "2027-04-30" },
    { starts_on: "2027-04-01", ends_on: "2027-04-01" },
  ]) {
    expect(new CampaignChangeValue(campaignOf(extra))).toMatchObject(extra)
  }

  const campaign = campaignOf()

  for (const extra of [
    { starts_on: "2027-04-02", ends_on: "2027-04-01" },
    { parent_id: campaign.id },
    { name: " " },
  ]) {
    expect(() => new CampaignChangeValue({ ...campaign, ...extra })).toThrow()
  }
})

test("項目ごとの長さは限らず、一覧に並べられない大きさの一件だけを断る", () => {
  expect(new CampaignChangeValue(campaignOf({ note: "a".repeat(19_000) })).note).toHaveLength(
    19_000,
  )
  expect(() => new CampaignChangeValue(campaignOf({ note: "a".repeat(20_000) }))).toThrow(
    /too long/,
  )
})
