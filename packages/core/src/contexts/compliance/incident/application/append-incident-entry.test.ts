import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentEntryRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-entry.repository"
import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import type { IncidentEntryChange } from "@open-base/core/compliance/incident/domain/values/incident-entry-change.value"
import { expect, test } from "vitest"
import { AppendIncidentEntry } from "@open-base/core/compliance/incident/application/append-incident-entry"
import { incidentsOf } from "@open-base/core/compliance/incident/test/application.test-support"
import type { IncidentEntryEntity } from "@open-base/core/compliance/incident/domain/entities/incident-entry.entity"
import {
  entryOf,
  failureOf,
  incidentOf,
  now,
  savedEntryOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

const incident = incidentOf({ expected_revision: 1 })

function fake(
  state: {
    incident?: IncidentChange | null
    replay?: IncidentEntryChange
    existing?: IncidentEntryChange
    corrected?: IncidentEntryChange
  } = {},
) {
  const saved: { incidentId: string; incidentRevision: number }[] = []
  const context = {
    incidentsRepository: repositoryFake(
      IncidentRepository,
      incidentsOf(state.incident === undefined ? incident : state.incident),
    ),
    entriesRepository: repositoryFake(IncidentEntryRepository, {
      load: async () => ({
        replay: state.replay ? savedEntryOf(state.replay) : null,
        existing: state.existing ? savedEntryOf(state.existing) : null,
      }),
      readCorrected: async () => ({
        corrected: state.corrected && savedEntryOf(state.corrected),
        alreadyCorrected: false,
      }),
      save: async (entry: IncidentEntryEntity, _key: string, incidentRevision: number) => {
        saved.push({ incidentId: entry.incidentId, incidentRevision })
        return { id: entry.id, revision: 1 }
      },
    }),
  }
  return { context, saved }
}

test("経過は読んだ事故の版を付けて足す", async () => {
  const entry = entryOf(incident.id)
  const { context, saved } = fake()
  expect(
    await new AppendIncidentEntry(unitContext, context).execute({ ...entry, key: "key", now }),
  ).toEqual({
    id: entry.id,
    revision: 1,
  })
  expect(saved[0]).toMatchObject({ incidentId: incident.id, incidentRevision: 2 })
})

test("事故が無ければ、同じ識別子の経過があれば、終了した事故には足さない", async () => {
  const entry = entryOf(incident.id)
  expect(
    failureOf(
      await new AppendIncidentEntry(unitContext, fake({ incident: null }).context).execute({
        ...entry,
        key: "key",
        now,
      }),
    ),
  ).toEqual([NotFoundError, "incident_not_found"])
  expect(
    failureOf(
      await new AppendIncidentEntry(unitContext, fake({ existing: entry }).context).execute({
        ...entry,
        key: "key",
        now,
      }),
    ),
  ).toEqual([ConflictError, "incident_entry_exists"])
  expect(
    failureOf(
      await new AppendIncidentEntry(
        unitContext,
        fake({ incident: { ...incident, status: "closed" } }).context,
      ).execute({ ...entry, key: "key", now }),
    ),
  ).toEqual([ConflictError, "incident_closed"])
})

test("訂正は元の記録を読んで同じ種類か確かめ、再送は記録済みの経過を返す", async () => {
  const original = entryOf(incident.id)
  const correction = entryOf(incident.id, { corrects_id: original.id, kind: "recovery" })
  expect(
    failureOf(
      await new AppendIncidentEntry(unitContext, fake({ corrected: original }).context).execute({
        ...correction,
        key: "key",
        now,
      }),
    ),
  ).toEqual([ConflictError, "incident_correction_kind_mismatch"])
  const replayed = fake({ replay: original })
  expect(
    await new AppendIncidentEntry(unitContext, replayed.context).execute({
      ...original,
      key: "key",
      now,
    }),
  ).toEqual({
    id: original.id,
    revision: 1,
  })
  expect(
    failureOf(
      await new AppendIncidentEntry(unitContext, replayed.context).execute({
        ...original,
        body: "Other",
        key: "key",
        now,
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
})
