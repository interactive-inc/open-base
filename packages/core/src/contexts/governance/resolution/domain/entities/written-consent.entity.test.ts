import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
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
if (saved instanceof ApplicationError) {
  throw saved
}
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
  const resolutionWrittenTargetInvalid = WrittenConsentEntity.record(
    consentOf(command.id, auditor.id),
    context,
  )
  expect(resolutionWrittenTargetInvalid).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenTargetInvalid).toMatchObject({
    code: "resolution_written_target_invalid",
  })
  const resolutionWrittenTargetInvalid2 = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id, { kind: "objection" }),
    context,
  )
  expect(resolutionWrittenTargetInvalid2).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenTargetInvalid2).toMatchObject({
    code: "resolution_written_target_invalid",
  })
  const recorded = [consentOf(command.id, director1!.id)]
  const resolutionWrittenTargetRecorded = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id),
    {
      ...context,
      consents: recorded,
    },
  )
  expect(resolutionWrittenTargetRecorded).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenTargetRecorded).toMatchObject({
    code: "resolution_written_target_recorded",
  })
  const resolutionWrittenRevisionChanged = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id, { proposal_revision: 2 }),
    context,
  )
  expect(resolutionWrittenRevisionChanged).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenRevisionChanged).toMatchObject({
    code: "resolution_written_revision_changed",
  })
})

test("決議になった提案、異議の述べられた提案、取り下げた提案には記録しない", () => {
  const all = [consentOf(command.id, director1!.id), consentOf(command.id, director2!.id)]
  const resolutionWrittenResolved = WrittenConsentEntity.record(
    consentOf(command.id, auditor.id, { kind: "objection" }),
    {
      ...context,
      consents: all,
    },
  )
  expect(resolutionWrittenResolved).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenResolved).toMatchObject({ code: "resolution_written_resolved" })
  const objected = [consentOf(command.id, auditor.id, { kind: "objection" })]
  const resolutionWrittenObjected = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id),
    {
      ...context,
      consents: objected,
    },
  )
  expect(resolutionWrittenObjected).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenObjected).toMatchObject({ code: "resolution_written_objected" })
  const resolutionWrittenClosed = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id),
    {
      ...context,
      proposal: { ...proposal, snapshot: { ...proposal.snapshot, status: "withdrawn" } },
    },
  )
  expect(resolutionWrittenClosed).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenClosed).toMatchObject({ code: "resolution_written_closed" })
  const resolutionWrittenNotFound = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id),
    {
      ...context,
      proposal: null,
    },
  )
  expect(resolutionWrittenNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionWrittenNotFound).toMatchObject({ code: "resolution_written_not_found" })
})

test("届いた日時は提案した日より前にも今より後にもせず、記録は人の本人に限る", () => {
  const resolutionWrittenDeclaredBeforeProposal = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id, { declared_at: "2027-06-19T23:59:00+09:00" }),
    context,
  )
  expect(resolutionWrittenDeclaredBeforeProposal).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenDeclaredBeforeProposal).toMatchObject({
    code: "resolution_written_declared_before_proposal",
  })
  // 会社の暦日では提案した日に届いている。
  expect(
    WrittenConsentEntity.record(
      consentOf(command.id, director1!.id, { declared_at: "2027-06-19T15:30:00Z" }),
      context,
    ),
  ).toBeInstanceOf(WrittenConsentEntity)
  const resolutionWrittenDeclaredInFuture = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id, { declared_at: "2027-06-30T13:00:00+09:00" }),
    context,
  )
  expect(resolutionWrittenDeclaredInFuture).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenDeclaredInFuture).toMatchObject({
    code: "resolution_written_declared_in_future",
  })
  const resolutionHumanDecisionRequired = WrittenConsentEntity.record(
    consentOf(command.id, director1!.id),
    {
      ...context,
      decidedByHuman: false,
    },
  )
  expect(resolutionHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(resolutionHumanDecisionRequired).toMatchObject({
    code: "resolution_human_decision_required",
  })
})
