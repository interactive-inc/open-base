import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"
import { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { expect, test } from "vitest"
import { type JournalEntryChecks } from "@open-base/core/accounting/journal/lib/plan-journal-entry"
import { RecordJournalEntry } from "@open-base/core/accounting/journal/application/record-journal-entry"
import {
  type JournalEntrySnapshot,
  JournalEntryEntity,
} from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { JournalPeriodSnapshot } from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import {
  approvalFor,
  approver,
  chart,
  draftOf,
  preparer,
} from "@open-base/core/accounting/journal/test/journal.test-support"

const guard = fakeWriteEffect({ kind: "approval-guard" })
const taxGuard = fakeWriteEffect({ kind: "tax-guard" })
const reference = fakeWriteEffect({ kind: "reference" })
const recordedAt = "2027-04-10T00:00:00Z"

function fake(
  state: {
    replay?: { snapshot: JournalEntrySnapshot; revision: number }
    latest?: JournalEntrySnapshot
    periods?: JournalPeriodSnapshot[]
  } = {},
) {
  const saved: { entry: JournalEntryEntity; references: readonly object[] }[] = []
  const reads: string[] = []
  const store = {
    journalEntryRepository: repositoryFake(JournalEntryRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      findCorrectionTarget: async () => {
        reads.push("correction")
        return null
      },
      save: async (entry: JournalEntryEntity, _key: string, references: readonly WriteEffect[]) => {
        saved.push({ entry, references })
        return { id: entry.id, revision: entry.expectedRevision + 1 }
      },
    }),
    journalAccountRepository: repositoryFake(JournalAccountRepository, {
      findActiveByCodes: async (codes: readonly string[]) => {
        reads.push("accounts")
        return chart.filter((account) => codes.includes(account.code))
      },
    }),
    journalPeriodRepository: repositoryFake(JournalPeriodRepository, {
      findOverlapping: async () => {
        reads.push("periods")
        return state.periods ?? []
      },
    }),
  }
  return { store, saved, reads }
}

function preparation(overrides: Partial<JournalEntryChecks<WriteEffect>> = {}) {
  const calls: unknown[][] = []
  const prepare: JournalEntryChecks<WriteEffect> = {
    accountId: preparer,
    authorize: async (...args) => {
      calls.push(["authorize", ...args])
      throw new Error("unexpected authorization")
    },
    tax: async () => {
      calls.push(["tax"])
      return { result: null, guards: [taxGuard] }
    },
    references: async (entry) => (entry.checksCounterparty ? [reference] : []),
    ...overrides,
  }
  return { prepare, calls }
}

function draftSnapshot(command: Readonly<EntryChangeValue> = draftOf()) {
  const entity = JournalEntryEntity.change(null, command, {
    accountId: preparer,
    approval: null,
    tax: null,
    accounts: chart,
    closed: false,
    original: null,
  })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity.toSnapshot()
}

function postingOf(draft: JournalEntrySnapshot): Readonly<EntryChangeValue> {
  return {
    ...JournalEntryEntity.commandOf(draft),
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: 7 },
    reason: "Approved",
  }
}

test("下書きは税額の照合と取引先の確認を同じバッチに並べて保存し、承認を読まない", async () => {
  const { store, saved, reads } = fake()
  const { prepare, calls } = preparation()
  const command = draftOf({ counterparty: { id: crypto.randomUUID(), revision: 1, name: "Buyer" } })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([["tax"]])
  expect(reads).toEqual(["accounts"])
  expect(saved[0]?.references).toEqual([taxGuard, reference])
})

test("再送は保存せずに同じ版を返し、内容が違えば冪等キーの再利用として拒否する", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ replay: { snapshot: draft, revision: 1 }, latest: draft })
  const { prepare, calls } = preparation()
  const key = crypto.randomUUID()
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...JournalEntryEntity.commandOf(draft),
      key,
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...JournalEntryEntity.commandOf(draft),
      description: "Other",
      key,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
  expect(calls).toEqual([])
})

test("古い版を前提にした変更は外部の確認より先に競合として拒否する", async () => {
  const draft = draftSnapshot()
  const { store, saved, reads } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  const stale = { ...JournalEntryEntity.commandOf(draft), change: { type: "revised" as const } }
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...stale,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_entry_revision_conflict" })
  expect([saved, reads, calls]).toEqual([[], [], []])
})

test("税額を計算できない下書きは保存しない", async () => {
  for (const failure of ["journal_tax_rounding_unset", "journal_tax_invalid"] as const) {
    const { store, saved } = fake()
    const { prepare } = preparation({ tax: async () => new ConflictError(failure) })
    expect(
      await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
        ...draftOf(),
        key: crypto.randomUUID(),
      }),
    ).toMatchObject({ constructor: ConflictError, code: failure })
    expect(saved).toEqual([])
  }
})

test("計上は下書きを記録した人と時刻で承認を確かめ、承認の照合を同じバッチに並べる", async () => {
  const draft = draftSnapshot()
  const { store, saved, reads } = fake({ latest: draft })
  const { prepare, calls } = preparation({
    accountId: approver,
    authorize: async (...args) => {
      calls.push(["authorize", ...args])
      return { approval: approvalFor(JournalEntryEntity.approvalPayloadOf(draft)!), guard }
    },
  })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...postingOf(draft),
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([["authorize", 7, preparer, recordedAt]])
  expect(reads).toEqual(["accounts", "periods"])
  expect(saved[0]?.references).toEqual([guard])
  expect(saved[0]!.entry.toSnapshot()).toMatchObject({
    status: "posted",
    prepared_by: preparer,
  })
})

test("締めた期間の日付の仕訳は計上しない", async () => {
  const draft = draftSnapshot()
  const closed = { status: "closed" } as JournalPeriodSnapshot
  const { store, saved } = fake({ latest: draft, periods: [closed] })
  const { prepare } = preparation({
    authorize: async () => ({
      approval: approvalFor(JournalEntryEntity.approvalPayloadOf(draft)!),
      guard,
    }),
  })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...postingOf(draft),
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_period_closed" })
  expect(saved).toEqual([])
})

test("取消の下書きは科目、税額、元の仕訳を読まずに保存する", async () => {
  const draft = draftSnapshot()
  const { store, saved, reads } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  const discard: Readonly<EntryChangeValue> = {
    ...JournalEntryEntity.commandOf(draft),
    expected_revision: 1,
    status: "discarded",
    change: { type: "discarded" },
  }
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...discard,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect([reads, calls, saved[0]?.references]).toEqual([[], [], []])
})

test("訂正の仕訳は元の仕訳が見つからなければ拒否する", async () => {
  const { store, saved, reads } = fake()
  const { prepare } = preparation()
  const reversal = draftOf({ corrects: { entry_id: crypto.randomUUID(), kind: "reversal" } })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...reversal,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_correction_invalid" })
  expect(reads).toEqual(["accounts", "correction"])
  expect(saved).toEqual([])
})
