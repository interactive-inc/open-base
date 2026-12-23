import { writtenResolutionContentRules } from "@open-base/core/governance/resolution/lib/written-resolution-content-rules"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { type WrittenResolutionValue } from "@open-base/core/governance/resolution/domain/values/written-resolution.value"
import {
  type FrozenReferences,
  type FrozenOfficer,
  type FrozenShareholder,
} from "@open-base/core/governance/resolution/lib/frozen-references-rules"
import { type MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"
import {
  meetingBodyRules,
  type OfficerKind,
} from "@open-base/core/governance/resolution/lib/meeting-body-rules"

/** 版を固定する役員等。識別子は記録の中で指す名前、区分は任期に求める区分。 */
export type OfficerReference = Readonly<{
  attendee_id: string
  officer_id: string
  kind: OfficerKind
}>

/** 版を固定する相手。取締役、監査役、会計参与はCompanyの役員等の任期、株主は株主名簿の記載。 */
type ResolutionReferences = Readonly<{
  officers: ReadonlyArray<OfficerReference>
  shareholders: ReadonlyArray<Readonly<{ attendee_id: string; shareholder_id: string }>>
}>

type Term = Readonly<{
  officer_id: string
  officer_revision: number
  kind: string
  holder_type: "person" | "corporation"
  person_id: string | null
  employee_id: string | null
  outside: boolean
  starts_on: string
  ended_on: string | null
  organization_revision: number
}>

export class ResolutionReferencesService {
  /** 代表取締役の任期だけでは取締役として出席できない。会計参与の区分は会社の表記に合わせる。 */
  validateOfficerTerms(references: readonly OfficerReference[], terms: ReadonlyMap<string, Term>) {
    for (const officer of references) {
      const term = terms.get(officer.officer_id)

      if (!term) {
        return new NotFoundError("resolution_officer_not_found")
      }

      const kind = officer.kind === "accounting_advisor" ? "accounting-advisor" : officer.kind

      if (term.kind !== kind) {
        return new ConflictError("resolution_officer_kind_mismatch")
      }
    }

    return null
  }

  freezeOfficers(
    references: readonly OfficerReference[],
    terms: ReadonlyMap<string, Term>,
    representatives: ReadonlyMap<string, Term>,
  ) {
    const officers: FrozenOfficer[] = []

    for (const officer of references) {
      const term = terms.get(officer.officer_id)!

      const representative =
        officer.kind !== "director" || term.person_id === null
          ? undefined
          : [...representatives.values()].find((item) => item.person_id === term.person_id)

      officers.push({
        attendee_id: officer.attendee_id,
        officer_id: term.officer_id,
        officer_revision: term.officer_revision,
        kind: officer.kind,
        holder_type: term.holder_type,
        person_id: term.person_id,
        employee_id: term.employee_id,
        outside: term.outside,
        starts_on: term.starts_on,
        ended_on: term.ended_on,
        representative: representative
          ? {
              officer_id: representative.officer_id,
              officer_revision: representative.officer_revision,
            }
          : null,
        organization_revision: term.organization_revision,
      })
    }

    return officers
  }

  /** 株主ごとに、読んだ記載の版を固定する。記載が無い株主がいれば、誰も固定しない。 */
  freezeShareholders(
    references: ResolutionReferences["shareholders"],
    revisions: ReadonlyMap<string, number>,
  ) {
    const shareholders: FrozenShareholder[] = []

    for (const holder of references) {
      const revision = revisions.get(holder.shareholder_id)

      if (revision === undefined) {
        return new NotFoundError("shareholder_not_found")
      }

      shareholders.push({ ...holder, shareholder_revision: revision })
    }

    return shareholders
  }

  /** 会議の出席者から、版を固定する相手を取り出す。 */
  meetingReferences(command: MeetingChangeValue): ResolutionReferences {
    return {
      officers: command.attendees.flatMap((attendee) =>
        "officer_id" in attendee && meetingBodyRules.isOfficerKind(attendee.kind)
          ? [{ attendee_id: attendee.id, officer_id: attendee.officer_id, kind: attendee.kind }]
          : [],
      ),
      shareholders: command.attendees.flatMap((attendee) =>
        attendee.kind === "shareholder"
          ? [{ attendee_id: attendee.id, shareholder_id: attendee.shareholder_id }]
          : [],
      ),
    }
  }

  /** 提案から、版を固定する相手を取り出す。提案した人は `PROPOSER_REFERENCE_ID` で指す。 */
  writtenReferences(command: WrittenResolutionValue): ResolutionReferences {
    return {
      officers: [
        ...command.targets.flatMap((target) =>
          target.kind === "director"
            ? [{ attendee_id: target.id, officer_id: target.officer_id, kind: "director" as const }]
            : [],
        ),
        ...command.auditors.map((auditor) => ({
          attendee_id: auditor.id,
          officer_id: auditor.officer_id,
          kind: "auditor" as const,
        })),
        ...(command.proposer.kind === "director"
          ? [
              {
                attendee_id: writtenResolutionContentRules.PROPOSER_REFERENCE_ID,
                officer_id: command.proposer.officer_id,
                kind: "director" as const,
              },
            ]
          : []),
      ],
      shareholders: [
        ...command.targets.flatMap((target) =>
          target.kind === "shareholder"
            ? [{ attendee_id: target.id, shareholder_id: target.shareholder_id }]
            : [],
        ),
        ...(command.proposer.kind === "shareholder"
          ? [
              {
                attendee_id: writtenResolutionContentRules.PROPOSER_REFERENCE_ID,
                shareholder_id: command.proposer.shareholder_id,
              },
            ]
          : []),
      ],
    }
  }

  /**
   * 固定した版が、役員等と株主の相手とそれぞれ一つずつ対応し、役員等の任期の区分が求めた区分と同じか。合わなければ合成側の
   * 誤りとして扱う。
   */
  frozenMatchesReferences(references: ResolutionReferences, frozen: FrozenReferences) {
    const same = (left: string[], right: string[]) =>
      JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())

    return (
      same(
        references.officers.map((item) => `${item.attendee_id}:${item.officer_id}:${item.kind}`),
        frozen.officers.map((item) => `${item.attendee_id}:${item.officer_id}:${item.kind}`),
      ) &&
      same(
        references.shareholders.map((item) => `${item.attendee_id}:${item.shareholder_id}`),
        frozen.shareholders.map((item) => `${item.attendee_id}:${item.shareholder_id}`),
      )
    )
  }
}
