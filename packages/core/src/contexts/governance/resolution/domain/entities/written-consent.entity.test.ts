import { expect, test } from "vitest"
import { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import {
  consentOf,
  dateOf,
  now,
  today,
  writtenFrozenOf,
  writtenOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

const command = writtenOf()
const saved = WrittenResolutionEntity.change(null, command, {
  today,
  frozen: writtenFrozenOf(command),
  articles: { revision: 1, board_written_resolution: true },
  consents: [],
})
if (typeof saved === "string") throw new Error(saved)
const proposal = {
  revision: 1,
  snapshot: {
    frozen: saved.frozen,
    articles_revision: saved.articlesRevision,
    id: saved.id,
    expected_revision: saved.baseRevision,
    body: saved.body,
    proposed_on: saved.proposedOn,
    proposer: saved.proposer,
    subject: saved.subject,
    content: saved.content,
    targets: saved.targets,
    auditors: saved.auditors,
    status: saved.status,
    reason: saved.reason,
  },
}
const [director1, director2] = command.targets
const auditor = command.auditors[0]!
const context = { proposal, consents: [], now, dateOf, decidedByHuman: true }

test("対象者は同意を、監査役は異議を、提案中の最新の版に一人一つだけ記録する", () => {
  expect(WrittenConsentEntity.record(consentOf(command.id, director1!.id), context)).toBeInstanceOf(
    WrittenConsentEntity,
  )
  expect(
    WrittenConsentEntity.record(consentOf(command.id, auditor.id, { kind: "objection" }), context),
  ).toBeInstanceOf(WrittenConsentEntity)
  expect(WrittenConsentEntity.record(consentOf(command.id, auditor.id), context)).toBe(
    "resolution_written_target_invalid",
  )
  expect(
    WrittenConsentEntity.record(
      consentOf(command.id, director1!.id, { kind: "objection" }),
      context,
    ),
  ).toBe("resolution_written_target_invalid")
  const recorded = [consentOf(command.id, director1!.id)]
  expect(
    WrittenConsentEntity.record(consentOf(command.id, director1!.id), {
      ...context,
      consents: recorded,
    }),
  ).toBe("resolution_written_target_recorded")
  expect(
    WrittenConsentEntity.record(
      consentOf(command.id, director1!.id, { proposal_revision: 2 }),
      context,
    ),
  ).toBe("resolution_written_revision_changed")
})

test("決議になった提案、異議の述べられた提案、取り下げた提案には記録しない", () => {
  const all = [consentOf(command.id, director1!.id), consentOf(command.id, director2!.id)]
  expect(
    WrittenConsentEntity.record(consentOf(command.id, auditor.id, { kind: "objection" }), {
      ...context,
      consents: all,
    }),
  ).toBe("resolution_written_resolved")
  const objected = [consentOf(command.id, auditor.id, { kind: "objection" })]
  expect(
    WrittenConsentEntity.record(consentOf(command.id, director1!.id), {
      ...context,
      consents: objected,
    }),
  ).toBe("resolution_written_objected")
  expect(
    WrittenConsentEntity.record(consentOf(command.id, director1!.id), {
      ...context,
      proposal: { ...proposal, snapshot: { ...proposal.snapshot, status: "withdrawn" } },
    }),
  ).toBe("resolution_written_closed")
  expect(
    WrittenConsentEntity.record(consentOf(command.id, director1!.id), {
      ...context,
      proposal: null,
    }),
  ).toBe("resolution_written_not_found")
})

test("届いた日時は提案した日より前にも今より後にもせず、記録は人の本人に限る", () => {
  expect(
    WrittenConsentEntity.record(
      consentOf(command.id, director1!.id, { declared_at: "2027-06-19T23:59:00+09:00" }),
      context,
    ),
  ).toBe("resolution_written_declared_before_proposal")
  // 会社の暦日では提案した日に届いている。
  expect(
    WrittenConsentEntity.record(
      consentOf(command.id, director1!.id, { declared_at: "2027-06-19T15:30:00Z" }),
      context,
    ),
  ).toBeInstanceOf(WrittenConsentEntity)
  expect(
    WrittenConsentEntity.record(
      consentOf(command.id, director1!.id, { declared_at: "2027-06-30T13:00:00+09:00" }),
      context,
    ),
  ).toBe("resolution_written_declared_in_future")
  expect(
    WrittenConsentEntity.record(consentOf(command.id, director1!.id), {
      ...context,
      decidedByHuman: false,
    }),
  ).toBe("resolution_human_decision_required")
})
