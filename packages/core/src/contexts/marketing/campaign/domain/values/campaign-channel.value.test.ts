import { expect, test } from "vitest"
import { CampaignChannelValue } from "@open-base/core/marketing/campaign/domain/values/campaign-channel.value"

const target = { isExcluded: false, refusesCalls: false, refusesEmail: false }
const names = ["call", "email", "post", "event", "web", "other"] as const

test("断られた手段だけを避け、対象外の相手にはどの手段でも声を掛けない", () => {
  const accepting = (extra: Partial<typeof target>) =>
    names.filter((name) => new CampaignChannelValue({ name }).accepts({ ...target, ...extra }))

  expect(accepting({})).toEqual(names)
  expect(accepting({ refusesCalls: true })).toEqual(["email", "post", "event", "web", "other"])
  expect(accepting({ refusesEmail: true })).toEqual(["call", "post", "event", "web", "other"])
  expect(accepting({ isExcluded: true })).toEqual([])
})
