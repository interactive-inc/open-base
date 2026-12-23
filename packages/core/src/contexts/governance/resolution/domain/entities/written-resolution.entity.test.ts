import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { WrittenResolutionValue } from "@open-base/core/governance/resolution/domain/values/written-resolution.value"
import {
  articlesOf,
  changeWritten,
  consentOf,
  consentedOf,
  dateOf,
  nextId,
  saved,
  today,
  writtenFrozenOf,
  writtenOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

const articles = articlesOf(3)

test("取締役会の提案は提案した日に有効な定款の定めを求め、その版を固定する", () => {
  const proposal = writtenOf()
  const context = { today, frozen: writtenFrozenOf(proposal), articles: null, consents: [] }
  const resolutionArticlesNotProvided = changeWritten(null, proposal, context)
  expect(resolutionArticlesNotProvided).toBeInstanceOf(ConflictError)
  expect(resolutionArticlesNotProvided).toMatchObject({ code: "resolution_articles_not_provided" })
  const resolutionArticlesNotProvided2 = changeWritten(null, proposal, {
    ...context,
    articles: articlesOf(2, { board_written_resolution: false }),
  })
  expect(resolutionArticlesNotProvided2).toBeInstanceOf(ConflictError)
  expect(resolutionArticlesNotProvided2).toMatchObject({ code: "resolution_articles_not_provided" })
  const recorded = saved(changeWritten(null, proposal, { ...context, articles }))
  expect(recorded.articlesRevision).toBe(3)
  expect(recorded.frozen.officers.map((officer) => officer.attendee_id)).toContain(
    "00000000-0000-4000-8000-000000000000",
  )
})

test("株主総会の提案は定款の定めを求めず、対象者と提案した人を株主にする", () => {
  const shareholderId = nextId()
  const proposal = writtenOf({
    body: "shareholders",
    proposer: { kind: "shareholder", shareholder_id: shareholderId },
    targets: [{ id: nextId(), kind: "shareholder", shareholder_id: shareholderId }],
    auditors: [],
  })
  const recorded = saved(
    changeWritten(null, proposal, {
      today,
      frozen: writtenFrozenOf(proposal),
      articles: null,
      consents: [],
    }),
  )
  expect(recorded.articlesRevision).toBeNull()
  expect(() =>
    changeWritten(
      null,
      { ...proposal, auditors: [{ id: nextId(), officer_id: "a" }] },
      {
        today,
        frozen: writtenFrozenOf(proposal),
        articles: null,
        consents: [],
      },
    ),
  ).toThrow()
})

test("意思表示が記録された提案は内容を変えずに取り下げるだけで、決議になった提案と取り下げた提案には版を足さない", () => {
  const proposal = writtenOf()
  const frozen = writtenFrozenOf(proposal)
  const first = saved(
    changeWritten(null, proposal, {
      today,
      frozen,
      articles,
      consents: [],
    }),
  )
  const next = { ...proposal, expected_revision: 1 }
  const one = [consentOf(proposal.id, proposal.targets[0]!.id)]
  const context = { today, frozen, articles, consents: one }
  const resolutionWrittenDeclared = changeWritten(first, { ...next, subject: "Changed" }, context)
  expect(resolutionWrittenDeclared).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenDeclared).toMatchObject({ code: "resolution_written_declared" })
  const resolutionWrittenDeclared2 = changeWritten(
    first,
    { ...next, status: "withdrawn", subject: "Changed" },
    context,
  )
  expect(resolutionWrittenDeclared2).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenDeclared2).toMatchObject({ code: "resolution_written_declared" })
  expect(changeWritten(first, { ...next, status: "withdrawn" }, context)).toBeInstanceOf(
    WrittenResolutionEntity,
  )
  const all = proposal.targets.map((target) => consentOf(proposal.id, target.id))
  const resolutionWrittenResolved = changeWritten(
    first,
    { ...next, status: "withdrawn" },
    { ...context, consents: all },
  )
  expect(resolutionWrittenResolved).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenResolved).toMatchObject({ code: "resolution_written_resolved" })
  const withdrawn = new WrittenResolutionEntity({
    ...first,
    version: new WrittenResolutionValue({ ...next, status: "withdrawn" }),
  })
  const resolutionWrittenClosed = changeWritten(
    withdrawn,
    { ...proposal, expected_revision: 2 },
    { ...context, consents: [] },
  )
  expect(resolutionWrittenClosed).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenClosed).toMatchObject({ code: "resolution_written_closed" })
  const resolutionWrittenBodyFixed = changeWritten(
    first,
    {
      ...next,
      body: "shareholders",
      proposer: { kind: "shareholder", shareholder_id: nextId() },
      targets: [{ id: nextId(), kind: "shareholder", shareholder_id: nextId() }],
      auditors: [],
    },
    { ...context, consents: [] },
  )
  expect(resolutionWrittenBodyFixed).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenBodyFixed).toMatchObject({ code: "resolution_written_body_fixed" })
  const resolutionWrittenRevisionConflict = changeWritten(first, proposal, {
    ...context,
    consents: [],
  })
  expect(resolutionWrittenRevisionConflict).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenRevisionConflict).toMatchObject({
    code: "resolution_written_revision_conflict",
  })
  const resolutionWrittenProposedInFuture = changeWritten(
    null,
    { ...proposal, proposed_on: "2027-07-01" },
    { ...context, consents: [] },
  )
  expect(resolutionWrittenProposedInFuture).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenProposedInFuture).toMatchObject({
    code: "resolution_written_proposed_in_future",
  })
})

test("提案した人は対象者を兼ね、対象者と監査役は再任の日の二つの任期でも一人として数えて重なりを拒む", () => {
  const proposal = writtenOf()
  const context = { today, articles, consents: [] }
  expect(
    changeWritten(null, proposal, {
      ...context,
      frozen: writtenFrozenOf(proposal),
    }),
  ).toBeInstanceOf(WrittenResolutionEntity)
  const reelected = writtenOf({
    targets: [
      { id: nextId(), kind: "director", officer_id: "officer-ending" },
      { id: nextId(), kind: "director", officer_id: "officer-starting" },
    ],
  })
  const holders = { "officer-ending": "person-same", "officer-starting": "person-same" }
  const resolutionOfficerHolderDuplicate = changeWritten(null, reelected, {
    ...context,
    frozen: writtenFrozenOf(reelected, holders),
  })
  expect(resolutionOfficerHolderDuplicate).toBeInstanceOf(ConflictError)
  expect(resolutionOfficerHolderDuplicate).toMatchObject({
    code: "resolution_officer_holder_duplicate",
  })
})

test("監査役会の決議は省略できないので、監査役会の提案を受け付けない", () => {
  const proposal = { ...writtenOf(), body: "audit_board" } as unknown as ReturnType<
    typeof writtenOf
  >
  expect(() =>
    changeWritten(null, proposal, {
      today,
      frozen: writtenFrozenOf(writtenOf()),
      articles,
      consents: [],
    }),
  ).toThrow()
})

test("全員の同意がそろうまでは決議にせず、そろったら最後に届いた同意の日時を決議の日時にする", () => {
  const fields = writtenOf()
  const proposal = saved(
    changeWritten(null, fields, { today, frozen: writtenFrozenOf(fields), articles, consents: [] }),
  )
  const target1 = fields.targets[0]!.id
  const target2 = fields.targets[1]!.id
  const first = consentedOf(
    consentOf(proposal.id, target1, { declared_at: "2027-06-30T23:30:00+09:00" }),
  )
  expect(proposal.stateOf([first], dateOf)).toEqual({
    status: "pending",
    missing: [target2],
  })
  // 後から記録しても、届いた日時が早い同意は決議の日時にしない。
  const last = consentedOf(
    consentOf(proposal.id, target2, { declared_at: "2027-07-01T00:10:00+09:00" }),
  )
  expect(proposal.stateOf([last, first], dateOf)).toEqual({
    status: "resolved",
    resolved_at: "2027-07-01T00:10:00+09:00",
    resolved_on: "2027-07-01",
    retention: [
      { document: "written_consents", place: "head_office", years: 10, keep_until: "2037-07-01" },
    ],
  })
})

test("監査役の異議と取り下げは決議にしない", () => {
  const fields = writtenOf()
  const proposal = saved(
    changeWritten(null, fields, { today, frozen: writtenFrozenOf(fields), articles, consents: [] }),
  )
  const target1 = fields.targets[0]!.id
  const target2 = fields.targets[1]!.id
  const auditor = fields.auditors[0]!.id
  const consents = [
    consentedOf(
      consentOf(proposal.id, target1, {
        kind: "consent",
        declared_at: "2027-06-30T10:00:00+09:00",
      }),
    ),
    consentedOf(
      consentOf(proposal.id, target2, {
        kind: "consent",
        declared_at: "2027-06-30T11:00:00+09:00",
      }),
    ),
    consentedOf(
      consentOf(proposal.id, auditor, {
        kind: "objection",
        declared_at: "2027-06-30T09:00:00+09:00",
      }),
    ),
  ]
  expect(proposal.stateOf(consents, dateOf)).toEqual({
    status: "objected",
    objected_by: [auditor],
  })
  expect(
    new WrittenResolutionEntity({
      ...proposal,
      version: new WrittenResolutionValue({ ...proposal.version, status: "withdrawn" }),
    }).stateOf(consents, dateOf),
  ).toEqual({
    status: "withdrawn",
  })
})
