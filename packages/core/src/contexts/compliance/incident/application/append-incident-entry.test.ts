import { expect, test } from "vitest"
import { appendIncidentEntry } from "@open-base/core/compliance/incident/application/append-incident-entry"
import {
  guardOf,
  incidentsOf,
} from "@open-base/core/compliance/incident/application/application.test-support"
import type { IncidentEntryEntity } from "@open-base/core/compliance/incident/domain/entities/incident-entry.entity"
import type {
  IncidentCommand,
  IncidentEntryCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import {
  entryOf,
  incidentOf,
  now,
} from "@open-base/core/compliance/incident/domain/incident.test-support"

const incident = incidentOf({ expected_revision: 1 })

function fake(
  state: {
    incident?: IncidentCommand | null
    replay?: { snapshot: IncidentEntryCommand; revision: number }
    existing?: IncidentEntryCommand
    corrected?: IncidentEntryCommand
  } = {},
) {
  const saved: Array<{ entry: IncidentEntryEntity; references: readonly D1PreparedStatement[] }> =
    []
  const context = {
    incidents: incidentsOf(state.incident === undefined ? incident : state.incident),
    entries: {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      readCorrected: async () => ({ corrected: state.corrected, alreadyCorrected: false }),
      save: async (
        entry: IncidentEntryEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ entry, references })
        return { id: entry.snapshot.id, revision: 1 }
      },
    },
  }
  return { context, saved }
}

test("経過は読んだ事故の版が最新のままであることを同じバッチで確かめて足す", async () => {
  const entry = entryOf(incident.id)
  const { context, saved } = fake()
  expect(await appendIncidentEntry(context, entry, "key", now)).toEqual({
    id: entry.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf(`${incident.id}:2`)])
})

test("事故が無ければ、同じ識別子の経過があれば、終了した事故には足さない", async () => {
  const entry = entryOf(incident.id)
  expect(await appendIncidentEntry(fake({ incident: null }).context, entry, "key", now)).toBe(
    "incident_not_found",
  )
  expect(await appendIncidentEntry(fake({ existing: entry }).context, entry, "key", now)).toBe(
    "incident_entry_exists",
  )
  expect(
    await appendIncidentEntry(
      fake({ incident: { ...incident, status: "closed" } }).context,
      entry,
      "key",
      now,
    ),
  ).toBe("incident_closed")
})

test("訂正は元の記録を読んで同じ種類か確かめ、再送は記録済みの経過を返す", async () => {
  const original = entryOf(incident.id)
  const correction = entryOf(incident.id, { corrects_id: original.id, kind: "recovery" })
  expect(
    await appendIncidentEntry(fake({ corrected: original }).context, correction, "key", now),
  ).toBe("incident_correction_kind_mismatch")
  const replayed = fake({ replay: { snapshot: original, revision: 1 } })
  expect(await appendIncidentEntry(replayed.context, original, "key", now)).toEqual({
    id: original.id,
    revision: 1,
  })
  expect(
    await appendIncidentEntry(replayed.context, { ...original, body: "Other" }, "key", now),
  ).toBe("idempotency_key_reused")
})
