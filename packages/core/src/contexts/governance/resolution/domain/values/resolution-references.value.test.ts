import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ResolutionReferencesValue } from "@open-base/core/governance/resolution/domain/values/resolution-references.value"
import { frozenOfficerOf } from "@open-base/core/governance/resolution/test/resolution.test-support"

const referencesOf = (
  officers: ConstructorParameters<typeof ResolutionReferencesValue>[0]["officers"],
) => new ResolutionReferencesValue({ officers, shareholders: [] })

test("取締役の任期を照合し、同じ人物の代表取締役の任期は別の版として固定する", () => {
  const director = frozenOfficerOf("attendee", "director-term", "director")
  const representative = {
    ...director,
    kind: "representative-director",
    officer_id: "representative-term",
    officer_revision: 4,
  }
  const resolutionOfficerNotFound = referencesOf([director]).officerFailure(new Map())
  expect(resolutionOfficerNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionOfficerNotFound).toMatchObject({ code: "resolution_officer_not_found" })
  const resolutionOfficerKindMismatch = referencesOf([
    { ...director, officer_id: representative.officer_id },
  ]).officerFailure(new Map([[representative.officer_id, representative]]))
  expect(resolutionOfficerKindMismatch).toBeInstanceOf(ConflictError)
  expect(resolutionOfficerKindMismatch).toMatchObject({ code: "resolution_officer_kind_mismatch" })
  const terms = new Map([[director.officer_id, director]])
  expect(referencesOf([director]).officerFailure(terms)).toBeNull()
  expect(
    referencesOf([director]).freezeOfficers(
      terms,
      new Map([[representative.officer_id, representative]]),
    ),
  ).toEqual([
    { ...director, representative: { officer_id: representative.officer_id, officer_revision: 4 } },
  ])
})

test("会計参与の区分をCompanyの任期に照合する", () => {
  const advisor = frozenOfficerOf("attendee", "advisor-term", "accounting_advisor")
  const terms = new Map([[advisor.officer_id, { ...advisor, kind: "accounting-advisor" }]])
  expect(referencesOf([advisor]).officerFailure(terms)).toBeNull()
})
