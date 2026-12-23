import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import type { AnnouncementChangeValue } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"
import { versionOf } from "@open-base/core/knowledge/announcement/test/announcement.test-support"

const today = "2027-04-01"
const recipients = [
  { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() },
  { employee_id: crypto.randomUUID(), account_id: null },
]
type Fields = Partial<ConstructorParameters<typeof AnnouncementChangeValue>[0]>

function saved(result: AnnouncementEntity | ApplicationError) {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

const draftOf = () => saved(AnnouncementEntity.open(versionOf()))

/** 前の版に、省いた項目を下書きの値で埋めた版を足す。 */
function change(
  previous: AnnouncementEntity,
  fields: Fields,
  context: { today?: string; recipients?: typeof recipients | null } = {},
) {
  return previous.change(versionOf({ expected_revision: previous.revision, ...fields }), {
    today: context.today ?? today,
    recipients: context.recipients ?? null,
  })
}

const published = () =>
  saved(change(draftOf(), { change: { type: "published" }, reason: "Publish" }, { recipients }))

test("下書きは最初の版だけで、掲載するまで対象者を持たない", () => {
  const draft = draftOf()
  expect(draft).toMatchObject({ status: "draft", publishedOn: null, recipients: null })
  expect(draft.notification).toBeNull()
  const invalidAnnouncementTransition = AnnouncementEntity.open(
    versionOf({ change: { type: "published" } }),
  )
  expect(invalidAnnouncementTransition).toBeInstanceOf(ConflictError)
  expect(invalidAnnouncementTransition).toMatchObject({ code: "invalid_announcement_transition" })
  const announcementRevisionConflict = AnnouncementEntity.open(versionOf({ expected_revision: 1 }))
  expect(announcementRevisionConflict).toBeInstanceOf(ConflictError)
  expect(announcementRevisionConflict).toMatchObject({ code: "announcement_revision_conflict" })
  const revised = saved(
    change(draft, {
      audience: { type: "employees", employee_ids: [recipients[0]!.employee_id] },
      change: { type: "revised" },
    }),
  )
  expect(revised.version.audience.type).toBe("employees")
})

test("掲載は今日を開始日にし、対象者と本文の版を固定して対象者に知らせる", () => {
  const draft = draftOf()
  const publish: Fields = { change: { type: "published" }, reason: "Publish" }
  const result = saved(change(draft, publish, { recipients }))
  expect(result).toMatchObject({
    status: "published",
    publishedOn: today,
    contentRevision: 2,
    recipients,
  })
  expect(result.notification).toBe("published")
  expect(result.publication([])?.accountIds).toEqual([recipients[0]!.account_id])
  const invalidAnnouncementTransition = change(draft, publish, { recipients: [] })
  expect(invalidAnnouncementTransition).toBeInstanceOf(ConflictError)
  expect(invalidAnnouncementTransition).toMatchObject({ code: "invalid_announcement_transition" })
  const announcementEnded = change(draft, publish, { today: "2027-05-01", recipients })
  expect(announcementEnded).toBeInstanceOf(ConflictError)
  expect(announcementEnded).toMatchObject({ code: "announcement_ended" })
})

test("掲載した後は題名、本文、終了日だけを訂正し、本文を変えたときだけ確認の版を改める", () => {
  const first = published()
  const amended: Fields = {
    body: "The office is closed on the last Thursday.",
    change: { type: "amended" },
    reason: "Wrong day",
  }
  const rewritten = saved(change(first, amended))
  expect(rewritten).toMatchObject({ contentRevision: 3, publishedOn: today, recipients })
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
    publicationKey: `${first.id}:3`,
    accountIds: [recipients[0]!.account_id],
  })
  const extended = saved(change(rewritten, { ...amended, ends_on: "2027-05-31", reason: "Extend" }))
  expect(extended.contentRevision).toBe(3)
  expect(extended.notification).toBeNull()
  expect(extended.publication(recipients)).toBeNull()
  const invalids: Fields[] = [
    { audience: { type: "employees", employee_ids: [recipients[0]!.employee_id] } },
    { requires_acknowledgment: false },
    { body: first.version.body, title: first.version.title },
    { change: { type: "revised" } },
  ]
  for (const invalid of invalids) {
    const invalidAnnouncementTransition = change(first, { ...amended, ...invalid })
    expect(invalidAnnouncementTransition).toBeInstanceOf(ConflictError)
    expect(invalidAnnouncementTransition).toMatchObject({ code: "invalid_announcement_transition" })
  }
  const announcementEnded = change(first, { ...amended, ends_on: "2027-03-31" })
  expect(announcementEnded).toBeInstanceOf(ConflictError)
  expect(announcementEnded).toMatchObject({ code: "announcement_ended" })
})

test("取り下げは内容を変えずに行い、取り下げた告知には版を足せない", () => {
  const first = published()
  const withdrawn = saved(change(first, { change: { type: "withdrawn" }, reason: "Cancelled" }))
  expect(withdrawn).toMatchObject({ status: "withdrawn", recipients, contentRevision: 2 })
  const invalidAnnouncementTransition = change(first, {
    title: "Other",
    change: { type: "withdrawn" },
  })
  expect(invalidAnnouncementTransition).toBeInstanceOf(ConflictError)
  expect(invalidAnnouncementTransition).toMatchObject({ code: "invalid_announcement_transition" })
  const announcementWithdrawn = change(withdrawn, { change: { type: "amended" }, body: "Again" })
  expect(announcementWithdrawn).toBeInstanceOf(ConflictError)
  expect(announcementWithdrawn).toMatchObject({ code: "announcement_withdrawn" })
  const discarded = saved(change(draftOf(), { change: { type: "withdrawn" } }))
  expect(discarded).toMatchObject({ status: "withdrawn", publishedOn: null })
})

test("題名の制御文字と、対象の重複を拒否する", () => {
  const id = crypto.randomUUID()
  const invalids: Fields[] = [
    { title: "Line\nbreak" },
    { audience: { type: "organization_units", organization_unit_ids: [id, id] } },
    { audience: { type: "employees", employee_ids: [] } },
  ]
  for (const invalid of invalids) {
    expect(() => versionOf(invalid)).toThrow()
  }
})

test("理由は省け、取り下げの版に前の版の理由を引き継がない", () => {
  const withdrawn = saved(change(draftOf(), { reason: undefined, change: { type: "withdrawn" } }))
  expect(withdrawn.status).toBe("withdrawn")
  expect(withdrawn.version).not.toHaveProperty("reason")
})

const reader = { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }
const offline = { employee_id: crypto.randomUUID(), account_id: null }
const done = { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }

/** 4月1日に掲載した告知の版。 */
const shown = (fields: Fields = {}) =>
  new AnnouncementEntity({
    version: versionOf({ expected_revision: 1, change: { type: "published" }, ...fields }),
    publishedOn: "2027-04-01",
    contentRevision: 2,
    recipients: [reader, offline, done],
  })
const announcement = shown()

test("掲載の期間は開始日と終了日を含む", () => {
  expect(announcement.isOnDisplay("2027-04-01")).toBe(true)
  expect(announcement.isOnDisplay("2027-04-30")).toBe(true)
  expect(announcement.isOnDisplay("2027-05-01")).toBe(false)
  expect(
    shown({ expected_revision: 2, change: { type: "withdrawn" } }).isOnDisplay("2027-04-10"),
  ).toBe(false)
})

test("確認は対象者が掲載中の最新の本文の版にだけ記録でき、対象者でなければ見つからないと同じにする", () => {
  const input = { revision: 2, employeeId: reader.employee_id, today: "2027-04-10" }
  expect(announcement.acknowledgmentFailure(input)).toBeNull()
  const announcementNotFound2 = announcement.acknowledgmentFailure({
    ...input,
    employeeId: crypto.randomUUID(),
  })
  expect(announcementNotFound2).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound2).toMatchObject({ code: "announcement_not_found" })
  const announcementNotFound3 = shown({
    expected_revision: 2,
    change: { type: "withdrawn" },
  }).acknowledgmentFailure(input)
  expect(announcementNotFound3).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound3).toMatchObject({ code: "announcement_not_found" })
  const announcementNotOnDisplay = announcement.acknowledgmentFailure({
    ...input,
    today: "2027-05-01",
  })
  expect(announcementNotOnDisplay).toBeInstanceOf(ConflictError)
  expect(announcementNotOnDisplay).toMatchObject({ code: "announcement_not_on_display" })
  const acknowledgmentNotRequired = shown({ requires_acknowledgment: false }).acknowledgmentFailure(
    input,
  )
  expect(acknowledgmentNotRequired).toBeInstanceOf(ConflictError)
  expect(acknowledgmentNotRequired).toMatchObject({ code: "acknowledgment_not_required" })
  const announcementRevisionConflict = announcement.acknowledgmentFailure({
    ...input,
    revision: 1,
  })
  expect(announcementRevisionConflict).toBeInstanceOf(ConflictError)
  expect(announcementRevisionConflict).toMatchObject({ code: "announcement_revision_conflict" })
})

test("未確認の人への通知は、確認していない対象者のうち通知を受けられる人に送る", () => {
  const input = { revision: 2, today: "2027-04-10", acknowledged: new Set([done.employee_id]) }
  expect(announcement.pendingRecipients(input)).toEqual([reader])
  const noPendingAcknowledgments = announcement.pendingRecipients({
    ...input,
    acknowledged: new Set([done.employee_id, reader.employee_id]),
  })
  expect(noPendingAcknowledgments).toBeInstanceOf(ConflictError)
  expect(noPendingAcknowledgments).toMatchObject({ code: "no_pending_acknowledgments" })
  const announcementRevisionConflict = announcement.pendingRecipients({ ...input, revision: 3 })
  expect(announcementRevisionConflict).toBeInstanceOf(ConflictError)
  expect(announcementRevisionConflict).toMatchObject({ code: "announcement_revision_conflict" })
  const acknowledgmentNotRequired = shown({ requires_acknowledgment: false }).pendingRecipients(
    input,
  )
  expect(acknowledgmentNotRequired).toBeInstanceOf(ConflictError)
  expect(acknowledgmentNotRequired).toMatchObject({ code: "acknowledgment_not_required" })
})
