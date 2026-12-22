import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import {
  incidentOf,
  nextOf,
  now,
  failureOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

test("最初の版は対応中で、発見した日時を今より後にしない", () => {
  expect(IncidentEntity.change(null, incidentOf(), now)).toBeInstanceOf(IncidentEntity)
  expect(failureOf(IncidentEntity.change(null, incidentOf({ status: "closed" }), now))).toEqual([
    ConflictError,
    "incident_status_invalid",
  ])
  expect(
    failureOf(
      IncidentEntity.change(null, incidentOf({ discovered_at: "2027-04-11T00:00:00.000Z" }), now),
    ),
  ).toEqual([ConflictError, "incident_discovered_in_future"])
  expect(failureOf(IncidentEntity.change(null, incidentOf({ expected_revision: 1 }), now))).toEqual(
    [ConflictError, "incident_revision_conflict"],
  )
})

test("発見した日時と発見者は変えず、種類、区分、状態は版で改める", () => {
  const first = incidentOf()
  const changed = nextOf(first, {
    kind: "leak",
    categories: { ...first.categories, special_care: true },
    status: "closed",
  })
  expect(IncidentEntity.change(first, changed, now)).toBeInstanceOf(IncidentEntity)
  expect(
    failureOf(
      IncidentEntity.change(
        first,
        nextOf(first, { discovered_at: "2027-04-09T00:00:00.000Z" }),
        now,
      ),
    ),
  ).toEqual([ConflictError, "incident_content_fixed"])
  expect(
    failureOf(
      IncidentEntity.change(
        first,
        nextOf(first, { discoverer: { type: "text", description: "Someone else" } }),
        now,
      ),
    ),
  ).toEqual([ConflictError, "incident_content_fixed"])
  expect(
    failureOf(IncidentEntity.change(first, { ...changed, expected_revision: 3 }, now)),
  ).toEqual([ConflictError, "incident_revision_conflict"])
})

test("影響を受けた記録は持ち主の種類、識別子、版の参照だけを受け付ける", () => {
  const bad = incidentOf({
    affected_records: [{ owner: "External Person", id: "x", revision: 1 }],
  })
  expect(() => IncidentEntity.change(null, bad, now)).toThrow()
  const copy = {
    ...incidentOf(),
    affected_records: [{ owner: "external/person", id: "x", revision: 1, name: "Alex" }],
  }
  expect(() => IncidentEntity.change(null, copy as never, now)).toThrow()
})
