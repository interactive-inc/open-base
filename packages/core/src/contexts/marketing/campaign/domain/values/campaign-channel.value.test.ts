import { expect, test } from "vitest"
import { CampaignChannelValue } from "@open-base/core/marketing/campaign/domain/values/campaign-channel.value"

const target = {
  is_excluded: false,
  refuses_calls: false,
  refuses_fax: false,
  cannot_receive_email: false,
}
const names = ["call", "email", "fax", "post", "event", "web", "other"] as const

test("断られた手段だけを避け、対象外の相手にはどの手段でも声を掛けない", () => {
  const accepting = (extra: Partial<typeof target>) =>
    names.filter((name) => new CampaignChannelValue({ name }).accepts({ ...target, ...extra }))

  expect(accepting({})).toEqual(names)
  const without = (refused: (typeof names)[number]) => names.filter((name) => name !== refused)
  expect(accepting({ refuses_calls: true })).toEqual(without("call"))
  expect(accepting({ refuses_fax: true })).toEqual(without("fax"))
  expect(accepting({ cannot_receive_email: true })).toEqual(without("email"))
  expect(accepting({ is_excluded: true })).toEqual([])
})
