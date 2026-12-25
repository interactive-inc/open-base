import type { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"

type Fields = ConstructorParameters<typeof CampaignChangeValue>[0]

/** 名前と手段だけを決めた、これから始める電話のキャンペーン。 */
export function campaignOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Spring calls",
    channel: "call",
    status: "planned",
    starts_on: null,
    ends_on: null,
    parent_id: null,
    owner_employee_id: null,
    note: null,
    ...extra,
  }
}
