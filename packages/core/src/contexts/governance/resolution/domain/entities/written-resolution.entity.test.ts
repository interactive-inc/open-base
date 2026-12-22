import { expect, test } from "vitest"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import {
  consentOf,
  nextId,
  today,
  writtenFrozenOf,
  writtenOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

const articles = { revision: 3, board_written_resolution: true }

test("取締役会の提案は提案した日に有効な定款の定めを求め、その版を固定する", () => {
  const proposal = writtenOf()
  const context = { today, frozen: writtenFrozenOf(proposal), articles: null, consents: [] }
  expect(WrittenResolutionEntity.change(null, proposal, context)).toBe(
    "resolution_articles_not_provided",
  )
  expect(
    WrittenResolutionEntity.change(null, proposal, {
      ...context,
      articles: { revision: 2, board_written_resolution: false },
    }),
  ).toBe("resolution_articles_not_provided")
  const saved = WrittenResolutionEntity.change(null, proposal, { ...context, articles })
  if (typeof saved === "string") throw new Error(saved)
  expect(saved.articlesRevision).toBe(3)
  expect(saved.frozen.officers.map((officer) => officer.attendee_id)).toContain(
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
  const saved = WrittenResolutionEntity.change(null, proposal, {
    today,
    frozen: writtenFrozenOf(proposal),
    articles: null,
    consents: [],
  })
  if (typeof saved === "string") throw new Error(saved)
  expect(saved.articlesRevision).toBeNull()
  expect(() =>
    WrittenResolutionEntity.change(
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
  const first = WrittenResolutionEntity.change(null, proposal, {
    today,
    frozen,
    articles,
    consents: [],
  })
  if (typeof first === "string") throw new Error(first)
  const previous = { revision: 1, snapshot: toWrittenResolutionRecord(first) }
  const next = { ...proposal, expected_revision: 1 }
  const one = [consentOf(proposal.id, proposal.targets[0]!.id)]
  const context = { today, frozen, articles, consents: one }
  expect(WrittenResolutionEntity.change(previous, { ...next, subject: "Changed" }, context)).toBe(
    "resolution_written_declared",
  )
  expect(
    WrittenResolutionEntity.change(
      previous,
      { ...next, status: "withdrawn", subject: "Changed" },
      context,
    ),
  ).toBe("resolution_written_declared")
  expect(
    WrittenResolutionEntity.change(previous, { ...next, status: "withdrawn" }, context),
  ).toBeInstanceOf(WrittenResolutionEntity)
  const all = proposal.targets.map((target) => consentOf(proposal.id, target.id))
  expect(
    WrittenResolutionEntity.change(
      previous,
      { ...next, status: "withdrawn" },
      { ...context, consents: all },
    ),
  ).toBe("resolution_written_resolved")
  const withdrawn = {
    revision: 2,
    snapshot: { ...toWrittenResolutionRecord(first), status: "withdrawn" as const },
  }
  expect(
    WrittenResolutionEntity.change(
      withdrawn,
      { ...proposal, expected_revision: 2 },
      { ...context, consents: [] },
    ),
  ).toBe("resolution_written_closed")
  expect(
    WrittenResolutionEntity.change(
      previous,
      {
        ...next,
        body: "shareholders",
        proposer: { kind: "shareholder", shareholder_id: nextId() },
        targets: [{ id: nextId(), kind: "shareholder", shareholder_id: nextId() }],
        auditors: [],
      },
      { ...context, consents: [] },
    ),
  ).toBe("resolution_written_body_fixed")
  expect(WrittenResolutionEntity.change(previous, proposal, { ...context, consents: [] })).toBe(
    "resolution_written_revision_conflict",
  )
  expect(
    WrittenResolutionEntity.change(
      null,
      { ...proposal, proposed_on: "2027-07-01" },
      { ...context, consents: [] },
    ),
  ).toBe("resolution_written_proposed_in_future")
})

test("提案した人は対象者を兼ね、対象者と監査役は再任の日の二つの任期でも一人として数えて重なりを拒む", () => {
  const proposal = writtenOf()
  const context = { today, articles, consents: [] }
  expect(
    WrittenResolutionEntity.change(null, proposal, {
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
  expect(
    WrittenResolutionEntity.change(null, reelected, {
      ...context,
      frozen: writtenFrozenOf(reelected, holders),
    }),
  ).toBe("resolution_officer_holder_duplicate")
})

test("監査役会の決議は省略できないので、監査役会の提案を受け付けない", () => {
  const proposal = { ...writtenOf(), body: "audit_board" } as unknown as ReturnType<
    typeof writtenOf
  >
  expect(() =>
    WrittenResolutionEntity.change(null, proposal, {
      today,
      frozen: writtenFrozenOf(writtenOf()),
      articles,
      consents: [],
    }),
  ).toThrow()
})

function toWrittenResolutionRecord(value: WrittenResolutionEntity) {
  return {
    frozen: value.frozen,
    articles_revision: value.articlesRevision,
    id: value.id,
    expected_revision: value.baseRevision,
    body: value.body,
    proposed_on: value.proposedOn,
    proposer: value.proposer,
    subject: value.subject,
    content: value.content,
    targets: value.targets,
    auditors: value.auditors,
    status: value.status,
    reason: value.reason,
  }
}
