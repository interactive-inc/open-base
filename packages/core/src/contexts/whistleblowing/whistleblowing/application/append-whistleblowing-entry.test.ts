import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { WhistleblowingEntryRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"
import { type WhistleblowingEntryValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-entry.value"
import {
  handlerOf,
  testSealer,
} from "@open-base/core/whistleblowing/whistleblowing/test/application.test-support"
import { expect, test } from "vitest"
import { AppendWhistleblowingEntry } from "@open-base/core/whistleblowing/whistleblowing/application/append-whistleblowing-entry"
import type { WhistleblowingEntryEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-entry.entity"
import {
  entryOf,
  failureOf,
  savedEntryOf,
} from "@open-base/core/whistleblowing/whistleblowing/test/whistleblowing.test-support"

function fake(
  state: {
    found?: boolean
    existing?: Readonly<WhistleblowingEntryValue>
    replay?: Readonly<WhistleblowingEntryValue>
    corrected?: Readonly<WhistleblowingEntryValue>
  } = {},
) {
  const saved: WhistleblowingEntryEntity[] = []
  const context = {
    contents: testSealer,
    reportsRepository: repositoryFake(WhistleblowingReportRevisionRepository, {
      readState: async () =>
        state.found === false
          ? null
          : { kind: "public_interest" as const, status: "investigating" as const, revision: 1 },
    }),
    entriesRepository: repositoryFake(WhistleblowingEntryRepository, {
      load: async () => ({
        replay: state.replay ? savedEntryOf(state.replay) : null,
        existing: state.existing ? savedEntryOf(state.existing) : null,
      }),
      readCorrected: async () => ({
        corrected: state.corrected && savedEntryOf(state.corrected),
        alreadyCorrected: false,
      }),
      save: async (entry: WhistleblowingEntryEntity) => {
        saved.push(entry)
        return { id: entry.id, revision: 1 }
      },
    }),
  }
  return { context, saved }
}

const human = { handler: handlerOf(), decidedByHuman: true }

test("担当者は受け持つ通報に記録を追記し、訂正は元の記録を読んで同じ種類か確かめる", async () => {
  const entry = entryOf()
  const { context, saved } = fake()
  expect(
    await new AppendWhistleblowingEntry(unitContext, context).execute({
      ...entry,
      key: "key",
      ...human,
    }),
  ).toEqual({
    id: entry.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(unitContext, fake({ corrected: entry }).context).execute({
        ...entryOf({ corrects_id: entry.id, kind: "reporter_notice" }),
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_correction_kind_mismatch"])
})

test("無い通報、同じ識別子の記録、人でない要求、内容の違う再送は拒否する", async () => {
  const entry = entryOf()
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(unitContext, fake({ found: false }).context).execute({
        ...entry,
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([NotFoundError, "whistleblowing_report_not_found"])
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(unitContext, fake({ existing: entry }).context).execute({
        ...entry,
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_entry_exists"])
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(unitContext, fake().context).execute({
        ...entry,
        key: "key",
        ...human,
        decidedByHuman: false,
      }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_human_handler_required"])
  const replayed = fake({ replay: entry })
  expect(
    await new AppendWhistleblowingEntry(unitContext, replayed.context).execute({
      ...entry,
      key: "key",
      ...human,
    }),
  ).toEqual({
    id: entry.id,
    revision: 1,
  })
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(unitContext, replayed.context).execute({
        ...entry,
        body: "Other",
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
})

test("本文を開けないか暗号化できなければ、書かずに失敗を返す", async () => {
  const unavailable = new UnavailableError("unavailable", "whistleblowing_content_unavailable")
  const { context, saved } = fake()
  type Entries = ConstructorParameters<typeof AppendWhistleblowingEntry>[1]["entriesRepository"]
  const failing = (patch: Partial<Entries>) => ({
    ...context,
    entriesRepository: repositoryFake(
      WhistleblowingEntryRepository,
      patch,
      context.entriesRepository,
    ),
  })
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(
        unitContext,
        failing({ load: async () => unavailable }),
      ).execute({
        ...entryOf(),
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(
        unitContext,
        failing({ readCorrected: async () => unavailable }),
      ).execute({
        ...entryOf({ id: crypto.randomUUID(), corrects_id: entryOf().id }),
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(unitContext, {
        ...failing({}),
        reportsRepository: repositoryFake(WhistleblowingReportRevisionRepository, {
          readState: async () => unavailable,
        }),
      }).execute({ ...entryOf(), key: "key", ...human }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
  expect(saved).toEqual([])
  expect(
    failureOf(
      await new AppendWhistleblowingEntry(
        unitContext,
        failing({ save: async () => new UnavailableError("whistleblowing_content_unavailable") }),
      ).execute({ ...entryOf(), key: "key", ...human }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
})
