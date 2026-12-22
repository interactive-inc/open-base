import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ResolutionReferencesService } from "@open-base/core/governance/resolution/domain/services/resolution-references.service"
import { frozenOfficerOf } from "@open-base/core/governance/resolution/test/resolution.test-support"

test("取締役の任期を照合し、同じ人物の代表取締役の任期は別の版として固定する", () => {
  const service = new ResolutionReferencesService()
  const director = frozenOfficerOf("attendee", "director-term", "director")
  const representative = {
    ...director,
    kind: "representative-director",
    officer_id: "representative-term",
    officer_revision: 4,
  }
  const resolutionOfficerNotFound = service.validateOfficerTerms([director], new Map())
  expect(resolutionOfficerNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionOfficerNotFound).toMatchObject({ code: "resolution_officer_not_found" })
  const resolutionOfficerKindMismatch = service.validateOfficerTerms(
    [{ ...director, officer_id: representative.officer_id }],
    new Map([[representative.officer_id, representative]]),
  )
  expect(resolutionOfficerKindMismatch).toBeInstanceOf(ConflictError)
  expect(resolutionOfficerKindMismatch).toMatchObject({ code: "resolution_officer_kind_mismatch" })
  const terms = new Map([[director.officer_id, director]])
  expect(service.validateOfficerTerms([director], terms)).toBeNull()
  expect(
    service.freezeOfficers(
      [director],
      terms,
      new Map([[representative.officer_id, representative]]),
    ),
  ).toEqual([
    { ...director, representative: { officer_id: representative.officer_id, officer_revision: 4 } },
  ])
})

test("会計参与の区分をCompanyの任期に照合する", () => {
  const service = new ResolutionReferencesService()
  const advisor = frozenOfficerOf("attendee", "advisor-term", "accounting_advisor")
  const terms = new Map([[advisor.officer_id, { ...advisor, kind: "accounting-advisor" }]])
  expect(service.validateOfficerTerms([advisor], terms)).toBeNull()
})
