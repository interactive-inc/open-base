import { expect, test } from "vitest"
import { UnavailableError } from "@open-base/core/lib/errors"
import { appendWhistleblowingEntry } from "@open-base/core/compliance/whistleblowing/application/append-whistleblowing-entry"
import type { WhistleblowingEntryEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-entry.entity"
import type { WhistleblowingEntry } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import {
  entryOf,
  today,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

function fake(
  state: {
    found?: boolean
    existing?: WhistleblowingEntry
    replay?: { snapshot: WhistleblowingEntry; revision: number }
    corrected?: WhistleblowingEntry
  } = {},
) {
  const saved: WhistleblowingEntryEntity[] = []
  const context = {
    reports: {
      readState: async () =>
        state.found === false
          ? null
          : { kind: "public_interest" as const, status: "investigating" as const, revision: 1 },
    },
    entries: {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      readCorrected: async () => ({ corrected: state.corrected, alreadyCorrected: false }),
      save: async (entry: WhistleblowingEntryEntity) => {
        saved.push(entry)
        return { id: entry.snapshot.id, revision: 1 }
      },
    },
  }
  return { context, saved }
}

const human = { today, decidedByHuman: true }

test("担当者は受け持つ通報に記録を追記し、訂正は元の記録を読んで同じ種類か確かめる", async () => {
  const entry = entryOf()
  const { context, saved } = fake()
  expect(await appendWhistleblowingEntry(context, entry, "key", human)).toEqual({
    id: entry.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
  expect(
    await appendWhistleblowingEntry(
      fake({ corrected: entry }).context,
      entryOf({ corrects_id: entry.id, kind: "reporter_notice" }),
      "key",
      human,
    ),
  ).toBe("whistleblowing_correction_kind_mismatch")
})

test("無い通報、同じ識別子の記録、人でない要求、内容の違う再送は拒否する", async () => {
  const entry = entryOf()
  expect(await appendWhistleblowingEntry(fake({ found: false }).context, entry, "key", human)).toBe(
    "whistleblowing_report_not_found",
  )
  expect(
    await appendWhistleblowingEntry(fake({ existing: entry }).context, entry, "key", human),
  ).toBe("whistleblowing_entry_exists")
  expect(
    await appendWhistleblowingEntry(fake().context, entry, "key", { today, decidedByHuman: false }),
  ).toBe("whistleblowing_human_handler_required")
  const replayed = fake({ replay: { snapshot: entry, revision: 1 } })
  expect(await appendWhistleblowingEntry(replayed.context, entry, "key", human)).toEqual({
    id: entry.id,
    revision: 1,
  })
  expect(
    await appendWhistleblowingEntry(replayed.context, { ...entry, body: "Other" }, "key", human),
  ).toBe("idempotency_key_reused")
})

test("本文を開けないか暗号化できなければ、書かずに失敗を返す", async () => {
  const unavailable = new UnavailableError("unavailable", "whistleblowing_content_unavailable")
  const { context, saved } = fake()
  type Entries = Parameters<typeof appendWhistleblowingEntry>[0]["entries"]
  const failing = (patch: Partial<Entries>) => ({
    ...context,
    entries: { ...context.entries, ...patch } as Entries,
  })
  expect(
    await appendWhistleblowingEntry(
      failing({ load: async () => unavailable }),
      entryOf(),
      "key",
      human,
    ),
  ).toBe("whistleblowing_content_unavailable")
  expect(
    await appendWhistleblowingEntry(
      failing({ readCorrected: async () => unavailable }),
      entryOf({ id: crypto.randomUUID(), corrects_id: entryOf().id }),
      "key",
      human,
    ),
  ).toBe("whistleblowing_content_unavailable")
  expect(
    await appendWhistleblowingEntry(
      { ...failing({}), reports: { readState: async () => unavailable } },
      entryOf(),
      "key",
      human,
    ),
  ).toBe("whistleblowing_content_unavailable")
  expect(saved).toEqual([])
  expect(
    await appendWhistleblowingEntry(
      failing({ save: async () => "whistleblowing_content_unavailable" as const }),
      entryOf(),
      "key",
      human,
    ),
  ).toBe("whistleblowing_content_unavailable")
})
