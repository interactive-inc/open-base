import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { IncidentEntryChange } from "@open-base/core/compliance/incident/domain/values/incident-entry-change.value"
import { IncidentEntryEntity } from "@open-base/core/compliance/incident/domain/entities/incident-entry.entity"
import {
  entryOf,
  failureOf,
  now,
  savedEntryOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

type ChangeContext = Parameters<typeof IncidentEntryEntity.append>[1]

const append = (input: ReturnType<typeof entryOf>, context: ChangeContext) =>
  IncidentEntryEntity.append(new IncidentEntryChange(input), context)

const incidentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const open = {
  status: "open" as const,
  now,
  corrected: null,
  alreadyCorrected: false,
}

test("対応中の事故にだけ、今までに行った経過を足す", () => {
  expect(append(entryOf(incidentId), open)).toBeInstanceOf(IncidentEntryEntity)
  expect(failureOf(append(entryOf(incidentId), { ...open, status: "closed" }))).toEqual([
    ConflictError,
    "incident_closed",
  ])
  expect(
    failureOf(append(entryOf(incidentId, { occurred_at: "2027-04-11T00:00:00.000Z" }), open)),
  ).toEqual([ConflictError, "incident_entry_in_future"])
})

test("訂正は同じ事故の同じ種類の記録を一度だけ指し、元の記録は残す", () => {
  const original = entryOf(incidentId)
  const correction = entryOf(incidentId, { corrects_id: original.id })
  expect(append(correction, { ...open, corrected: savedEntryOf(original) })).toBeInstanceOf(
    IncidentEntryEntity,
  )
  expect(failureOf(append(correction, { ...open, corrected: undefined }))).toEqual([
    NotFoundError,
    "incident_correction_not_found",
  ])
  expect(
    failureOf(
      append(correction, {
        ...open,
        corrected: savedEntryOf({
          ...original,
          incident_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        }),
      }),
    ),
  ).toEqual([NotFoundError, "incident_correction_not_found"])
  expect(
    failureOf(
      append(correction, {
        ...open,
        corrected: savedEntryOf({ ...original, kind: "recovery" }),
      }),
    ),
  ).toEqual([ConflictError, "incident_correction_kind_mismatch"])
  expect(
    failureOf(
      append(correction, {
        ...open,
        corrected: savedEntryOf(original),
        alreadyCorrected: true,
      }),
    ),
  ).toEqual([ConflictError, "incident_already_corrected"])
})
