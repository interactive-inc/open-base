import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"

type Props = Readonly<{
  /** 識別子は記録の中で指す名前、区分は任期に求める区分。 */
  officers: ReadonlyArray<
    Readonly<{
      attendee_id: string
      officer_id: string
      kind: "director" | "auditor" | "accounting_advisor"
    }>
  >
  shareholders: ReadonlyArray<Readonly<{ attendee_id: string; shareholder_id: string }>>
}>

/** Companyから読んだ、ある日に在任する役員等の任期。 */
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

/**
 * 会議の出席者か提案の対象者のうち、その日の版を固定する相手。取締役、監査役、会計参与はCompanyの役員等の任期、株主は
 * 株主名簿の記載を指す。
 */
export class ResolutionReferencesValue {
  readonly officers
  readonly shareholders

  constructor(props: Props) {
    this.officers = props.officers
    this.shareholders = props.shareholders
    Object.freeze(this)
  }

  /** 読んだ任期の版を固定する。代表取締役の任期だけでは取締役として出席できない。 */
  freezeOfficers(terms: ReadonlyMap<string, Term>, representatives: ReadonlyMap<string, Term>) {
    const officers: FrozenReferencesValue["officers"] = []

    for (const officer of this.officers) {
      const term = this.termOf(officer, terms)

      if (term instanceof Error) {
        return term
      }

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

  /** 在任しない任期か、区分の違う任期を指す相手がいれば、その失敗。 */
  officerFailure(terms: ReadonlyMap<string, Term>) {
    for (const officer of this.officers) {
      const term = this.termOf(officer, terms)

      if (term instanceof Error) {
        return term
      }
    }

    return null
  }

  /** 株主ごとに、読んだ記載の版を固定する。記載が無い株主がいれば、誰も固定しない。 */
  freezeShareholders(revisions: ReadonlyMap<string, number>) {
    const shareholders: FrozenReferencesValue["shareholders"] = []

    for (const holder of this.shareholders) {
      const revision = revisions.get(holder.shareholder_id)

      if (revision === undefined) {
        return new NotFoundError("shareholder_not_found")
      }

      shareholders.push({ ...holder, shareholder_revision: revision })
    }

    return shareholders
  }

  /** 固定した版が、役員等と株主の相手とそれぞれ一つずつ対応し、役員等の任期の区分が求めた区分と同じか。 */
  isFrozenBy(frozen: FrozenReferencesValue) {
    return this.keysOf(this) === this.keysOf(frozen)
  }

  private termOf(officer: Props["officers"][number], terms: ReadonlyMap<string, Term>) {
    const term = terms.get(officer.officer_id)

    if (!term) {
      return new NotFoundError("resolution_officer_not_found")
    }

    // 会計参与の区分だけ、会社の表記が違う。
    const kind = officer.kind === "accounting_advisor" ? "accounting-advisor" : officer.kind

    return term.kind === kind ? term : new ConflictError("resolution_officer_kind_mismatch")
  }

  private keysOf(references: Props) {
    return JSON.stringify([
      references.officers
        .map((item) => `${item.attendee_id}:${item.officer_id}:${item.kind}`)
        .sort(),
      references.shareholders.map((item) => `${item.attendee_id}:${item.shareholder_id}`).sort(),
    ])
  }
}
