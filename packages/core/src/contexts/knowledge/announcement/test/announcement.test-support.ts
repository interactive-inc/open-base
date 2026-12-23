import { AnnouncementChangeValue } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"

type Fields = ConstructorParameters<typeof AnnouncementChangeValue>[0]

export const announcementId = crypto.randomUUID()

/** 告知の一つの版。省いた項目は、全員に向けた下書きの値になる。 */
export function versionOf(extra: Partial<Fields> = {}) {
  return new AnnouncementChangeValue({
    id: announcementId,
    expected_revision: 0,
    title: "Office closure",
    body: "The office is closed on the last Friday.",
    audience: { type: "all" },
    ends_on: "2027-04-30",
    requires_acknowledgment: true,
    change: { type: "drafted" },
    reason: "Draft",
    ...extra,
  })
}
