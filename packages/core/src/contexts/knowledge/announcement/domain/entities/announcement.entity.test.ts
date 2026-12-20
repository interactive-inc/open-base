import { expect, test } from "vitest"
import {
  AnnouncementEntity,
  type AnnouncementSnapshot,
} from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import {
  announcementCommandSchema,
  type AnnouncementCommand,
} from "@open-base/core/knowledge/announcement/domain/announcement-command"

const today = "2027-04-01"
const recipients = [
  { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() },
  { employee_id: crypto.randomUUID(), account_id: null },
]
const drafted: AnnouncementCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "Office closure",
  body: "The office is closed on the last Friday.",
  audience: { type: "all" },
  ends_on: "2027-04-30",
  requires_acknowledgment: true,
  change: { type: "drafted" },
  reason: "Draft",
}

function apply(
  previous: AnnouncementSnapshot | null,
  command: AnnouncementCommand,
  context: { today?: string; recipients?: typeof recipients | null } = {},
) {
  const result = AnnouncementEntity.change(previous, command, {
    today: context.today ?? today,
    recipients: context.recipients ?? null,
  })
  if (typeof result === "string") throw new Error(result)
  return result
}

function published() {
  const draft = apply(null, drafted).snapshot
  return apply(
    draft,
    { ...drafted, expected_revision: 1, change: { type: "published" }, reason: "Publish" },
    { recipients },
  )
}

test("下書きは最初の版だけで、掲載するまで対象者を持たない", () => {
  const draft = apply(null, drafted)
  expect(draft.snapshot).toMatchObject({ status: "draft", published_on: null, recipients: null })
  expect(draft.notification).toBeNull()
  expect(
    AnnouncementEntity.change(
      null,
      { ...drafted, change: { type: "published" } },
      { today, recipients },
    ),
  ).toBe("invalid_announcement_transition")
  expect(
    AnnouncementEntity.change(null, { ...drafted, expected_revision: 1 }, { today, recipients }),
  ).toBe("announcement_revision_conflict")
  const revised = apply(draft.snapshot, {
    ...drafted,
    expected_revision: 1,
    audience: { type: "employees", employee_ids: [recipients[0]!.employee_id] },
    change: { type: "revised" },
  })
  expect(revised.snapshot.audience.type).toBe("employees")
})

test("掲載は今日を開始日にし、対象者と本文の版を固定して対象者に知らせる", () => {
  const draft = apply(null, drafted).snapshot
  const command = {
    ...drafted,
    expected_revision: 1,
    change: { type: "published" },
    reason: "Publish",
  } as const
  const result = apply(draft, command, { recipients })
  expect(result.snapshot).toMatchObject({
    status: "published",
    published_on: today,
    content_revision: 2,
    recipients,
  })
  expect(result.notification).toBe("published")
  expect(AnnouncementEntity.change(draft, command, { today, recipients: [] })).toBe(
    "invalid_announcement_transition",
  )
  expect(AnnouncementEntity.change(draft, command, { today: "2027-05-01", recipients })).toBe(
    "announcement_ended",
  )
})

test("掲載した後は題名、本文、終了日だけを訂正し、本文を変えたときだけ確認の版を改める", () => {
  const first = published().snapshot
  const amended = {
    ...drafted,
    expected_revision: 2,
    body: "The office is closed on the last Thursday.",
    change: { type: "amended" },
    reason: "Wrong day",
  } as const
  const rewritten = apply(first, amended)
  expect(rewritten.snapshot).toMatchObject({
    content_revision: 3,
    published_on: today,
    recipients,
  })
  expect(rewritten.notification).toBe("amended")
  const extended = apply(rewritten.snapshot, {
    ...amended,
    expected_revision: 3,
    ends_on: "2027-05-31",
    reason: "Extend",
  })
  expect(extended.snapshot.content_revision).toBe(3)
  expect(extended.notification).toBeNull()
  for (const invalid of [
    { audience: { type: "employees", employee_ids: [recipients[0]!.employee_id] } },
    { requires_acknowledgment: false },
    { body: drafted.body, title: drafted.title },
    { change: { type: "revised" } },
  ])
    expect(
      AnnouncementEntity.change(first, { ...amended, ...invalid } as AnnouncementCommand, {
        today,
        recipients: null,
      }),
    ).toBe("invalid_announcement_transition")
  expect(
    AnnouncementEntity.change(
      first,
      { ...amended, ends_on: "2027-03-31" },
      {
        today,
        recipients: null,
      },
    ),
  ).toBe("announcement_ended")
})

test("取り下げは内容を変えずに行い、取り下げた告知には版を足せない", () => {
  const first = published().snapshot
  const withdrawn = apply(first, {
    ...drafted,
    expected_revision: 2,
    change: { type: "withdrawn" },
    reason: "Cancelled",
  })
  expect(withdrawn.snapshot).toMatchObject({ status: "withdrawn", recipients, content_revision: 2 })
  expect(
    AnnouncementEntity.change(
      first,
      { ...drafted, expected_revision: 2, title: "Other", change: { type: "withdrawn" } },
      { today, recipients: null },
    ),
  ).toBe("invalid_announcement_transition")
  expect(
    AnnouncementEntity.change(
      withdrawn.snapshot,
      { ...drafted, expected_revision: 3, change: { type: "amended" }, body: "Again" },
      { today, recipients: null },
    ),
  ).toBe("announcement_withdrawn")
  const discarded = apply(apply(null, drafted).snapshot, {
    ...drafted,
    expected_revision: 1,
    change: { type: "withdrawn" },
  })
  expect(discarded.snapshot).toMatchObject({ status: "withdrawn", published_on: null })
})

test("題名の制御文字と、対象の重複を拒否する", () => {
  for (const invalid of [
    { title: "Line\nbreak" },
    { audience: { type: "organization_units", organization_unit_ids: [drafted.id, drafted.id] } },
    { audience: { type: "employees", employee_ids: [] } },
  ])
    expect(announcementCommandSchema.safeParse({ ...drafted, ...invalid }).success).toBe(false)
})

test("理由は省け、取り下げの版に前の版の理由を引き継がない", () => {
  const draft = apply(null, drafted).snapshot
  const { reason: _reason, ...withoutReason } = drafted
  const withdrawn = apply(draft, {
    ...withoutReason,
    expected_revision: 1,
    change: { type: "withdrawn" },
  }).snapshot
  expect(withdrawn.status).toBe("withdrawn")
  expect(withdrawn).not.toHaveProperty("reason")
})
