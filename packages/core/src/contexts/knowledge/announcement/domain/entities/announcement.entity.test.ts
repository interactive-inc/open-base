import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import {
  AnnouncementEntity,
  type AnnouncementSnapshot,
} from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import { AnnouncementChangeValue } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"

const today = "2027-04-01"
const recipients = [
  { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() },
  { employee_id: crypto.randomUUID(), account_id: null },
]
const drafted: Readonly<AnnouncementChangeValue> = {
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
  command: Readonly<AnnouncementChangeValue>,
  context: { today?: string; recipients?: typeof recipients | null } = {},
) {
  const result = AnnouncementEntity.change(previous, command, {
    today: context.today ?? today,
    recipients: context.recipients ?? null,
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

function published() {
  const draft = recordOf(apply(null, drafted))
  return apply(
    draft,
    { ...drafted, expected_revision: 1, change: { type: "published" }, reason: "Publish" },
    { recipients },
  )
}

test("下書きは最初の版だけで、掲載するまで対象者を持たない", () => {
  const draft = apply(null, drafted)
  expect(recordOf(draft)).toMatchObject({ status: "draft", published_on: null, recipients: null })
  expect(draft.notification).toBeNull()
  const invalidAnnouncementTransition = AnnouncementEntity.change(
    null,
    { ...drafted, change: { type: "published" } },
    { today, recipients },
  )
  expect(invalidAnnouncementTransition).toBeInstanceOf(ConflictError)
  expect(invalidAnnouncementTransition).toMatchObject({ code: "invalid_announcement_transition" })
  const announcementRevisionConflict = AnnouncementEntity.change(
    null,
    { ...drafted, expected_revision: 1 },
    { today, recipients },
  )
  expect(announcementRevisionConflict).toBeInstanceOf(ConflictError)
  expect(announcementRevisionConflict).toMatchObject({ code: "announcement_revision_conflict" })
  const revised = apply(recordOf(draft), {
    ...drafted,
    expected_revision: 1,
    audience: { type: "employees", employee_ids: [recipients[0]!.employee_id] },
    change: { type: "revised" },
  })
  expect(revised.audience.type).toBe("employees")
})

test("掲載は今日を開始日にし、対象者と本文の版を固定して対象者に知らせる", () => {
  const draft = recordOf(apply(null, drafted))
  const command = {
    ...drafted,
    expected_revision: 1,
    change: { type: "published" },
    reason: "Publish",
  } as const
  const result = apply(draft, command, { recipients })
  expect(recordOf(result)).toMatchObject({
    status: "published",
    published_on: today,
    content_revision: 2,
    recipients,
  })
  expect(result.notification).toBe("published")
  expect(result.publication([])?.accountIds).toEqual([recipients[0]!.account_id])
  const invalidAnnouncementTransition = AnnouncementEntity.change(draft, command, {
    today,
    recipients: [],
  })
  expect(invalidAnnouncementTransition).toBeInstanceOf(ConflictError)
  expect(invalidAnnouncementTransition).toMatchObject({ code: "invalid_announcement_transition" })
  const announcementEnded = AnnouncementEntity.change(draft, command, {
    today: "2027-05-01",
    recipients,
  })
  expect(announcementEnded).toBeInstanceOf(ConflictError)
  expect(announcementEnded).toMatchObject({ code: "announcement_ended" })
})

test("掲載した後は題名、本文、終了日だけを訂正し、本文を変えたときだけ確認の版を改める", () => {
  const first = recordOf(published())
  const amended = {
    ...drafted,
    expected_revision: 2,
    body: "The office is closed on the last Thursday.",
    change: { type: "amended" },
    reason: "Wrong day",
  } as const
  const rewritten = apply(first, amended)
  expect(recordOf(rewritten)).toMatchObject({
    content_revision: 3,
    published_on: today,
    recipients,
  })
  expect(rewritten.notification).toBe("amended")
  expect(rewritten.publication([])?.accountIds).toEqual([])
  expect(
    rewritten.publication([
      recipients[0]!,
      recipients[0]!,
      recipients[1]!,
      { employee_id: crypto.randomUUID() },
    ]),
  ).toMatchObject({
    kind: "amended",
    publicationKey: `${drafted.id}:3`,
    accountIds: [recipients[0]!.account_id],
  })
  const extended = apply(recordOf(rewritten), {
    ...amended,
    expected_revision: 3,
    ends_on: "2027-05-31",
    reason: "Extend",
  })
  expect(extended.contentRevision).toBe(3)
  expect(extended.notification).toBeNull()
  expect(extended.publication(recipients)).toBeNull()
  for (const invalid of [
    { audience: { type: "employees", employee_ids: [recipients[0]!.employee_id] } },
    { requires_acknowledgment: false },
    { body: drafted.body, title: drafted.title },
    { change: { type: "revised" } },
  ]) {
    const invalidAnnouncementTransition = AnnouncementEntity.change(
      first,
      { ...amended, ...invalid } as AnnouncementChangeValue,
      {
        today,
        recipients: null,
      },
    )
    expect(invalidAnnouncementTransition).toBeInstanceOf(ConflictError)
    expect(invalidAnnouncementTransition).toMatchObject({ code: "invalid_announcement_transition" })
  }
  const announcementEnded = AnnouncementEntity.change(
    first,
    { ...amended, ends_on: "2027-03-31" },
    {
      today,
      recipients: null,
    },
  )
  expect(announcementEnded).toBeInstanceOf(ConflictError)
  expect(announcementEnded).toMatchObject({ code: "announcement_ended" })
})

test("取り下げは内容を変えずに行い、取り下げた告知には版を足せない", () => {
  const first = recordOf(published())
  const withdrawn = apply(first, {
    ...drafted,
    expected_revision: 2,
    change: { type: "withdrawn" },
    reason: "Cancelled",
  })
  expect(recordOf(withdrawn)).toMatchObject({
    status: "withdrawn",
    recipients,
    content_revision: 2,
  })
  const invalidAnnouncementTransition = AnnouncementEntity.change(
    first,
    { ...drafted, expected_revision: 2, title: "Other", change: { type: "withdrawn" } },
    { today, recipients: null },
  )
  expect(invalidAnnouncementTransition).toBeInstanceOf(ConflictError)
  expect(invalidAnnouncementTransition).toMatchObject({ code: "invalid_announcement_transition" })
  const announcementWithdrawn = AnnouncementEntity.change(
    recordOf(withdrawn),
    { ...drafted, expected_revision: 3, change: { type: "amended" }, body: "Again" },
    { today, recipients: null },
  )
  expect(announcementWithdrawn).toBeInstanceOf(ConflictError)
  expect(announcementWithdrawn).toMatchObject({ code: "announcement_withdrawn" })
  const discarded = apply(recordOf(apply(null, drafted)), {
    ...drafted,
    expected_revision: 1,
    change: { type: "withdrawn" },
  })
  expect(recordOf(discarded)).toMatchObject({ status: "withdrawn", published_on: null })
})

test("題名の制御文字と、対象の重複を拒否する", () => {
  for (const invalid of [
    { title: "Line\nbreak" },
    { audience: { type: "organization_units", organization_unit_ids: [drafted.id, drafted.id] } },
    { audience: { type: "employees", employee_ids: [] } },
  ]) {
    expect(AnnouncementChangeValue.schema.safeParse({ ...drafted, ...invalid }).success).toBe(false)
  }
})

test("理由は省け、取り下げの版に前の版の理由を引き継がない", () => {
  const draft = recordOf(apply(null, drafted))
  const { reason: _reason, ...withoutReason } = drafted
  const withdrawn = recordOf(
    apply(draft, {
      ...withoutReason,
      expected_revision: 1,
      change: { type: "withdrawn" },
    }),
  )
  expect(withdrawn.status).toBe("withdrawn")
  expect(withdrawn).not.toHaveProperty("reason")
})

function recordOf(entity: AnnouncementEntity) {
  return {
    id: entity.id,
    expected_revision: entity.baseRevision,
    title: entity.title,
    body: entity.body,
    audience: entity.audience,
    ends_on: entity.endsOn,
    requires_acknowledgment: entity.requiresAcknowledgment,
    change: entity.change,
    status: entity.status,
    published_on: entity.publishedOn,
    content_revision: entity.contentRevision,
    recipients: entity.recipients,
    ...(entity.reason === undefined ? {} : { reason: entity.reason }),
  }
}
