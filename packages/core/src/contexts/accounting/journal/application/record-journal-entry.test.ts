import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { expect, test } from "vitest"
import { JournalEntryReferenceAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-entry-reference.adapter"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { RecordJournalEntry } from "@open-base/core/accounting/journal/application/record-journal-entry"
import {
  type JournalEntrySnapshot,
  JournalEntryEntity,
} from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import {
  approvalFor,
  approver,
  chart,
  draftOf,
  preparer,
} from "@open-base/core/accounting/journal/test/journal.test-support"

/** 承認の照合が返す文。ユースケースは使わない。 */
const unusedGuard = fakeWriteEffect({ kind: "approval-guard" })
const recordedAt = "2027-04-10T00:00:00Z"
const inputs = {
  accountId: preparer,
  procedure: "journal_review@1",
  at: new Date("2027-04-12T00:00:00Z"),
  isCounterpartyCurrent: true,
}

function fake(
  state: {
    replay?: { snapshot: JournalEntrySnapshot; revision: number }
    latest?: JournalEntrySnapshot
  } = {},
) {
  const saved: { entry: JournalEntryEntity }[] = []
  const store = {
    journalEntryRepository: repositoryFake(JournalEntryRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      save: async (entry: JournalEntryEntity) => {
        saved.push({ entry })
        return { id: entry.id, revision: entry.expectedRevision + 1 }
      },
    }),
  }
  return { store, saved }
}

function preparation(
  state: {
    tax?: ConflictError
    approval?: ReturnType<typeof approvalFor>
    closed?: boolean
  } = {},
) {
  const calls: unknown[][] = []
  const prepare = {
    approval: repositoryFake(VerifyApprovedSubmission, {
      execute: async (props) => {
        calls.push(["authorize", props.number, props.author, props.submittedAt])
        if (!state.approval) {
          throw new Error("unexpected authorization")
        }
        return { approval: state.approval, guard: unusedGuard }
      },
    }),
    journalEntryReferenceAdapter: repositoryFake(JournalEntryReferenceAdapter, {
      execute: async (props) => {
        calls.push(["reference", props.entry.change.type])
        return (
          state.tax ?? {
            tax: null,
            accounts: chart,
            closed: state.closed ?? false,
            original: null,
          }
        )
      },
    }),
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

test("下書きは税額と勘定科目を読んで保存し、承認を読まない", async () => {
  const { store, saved } = fake()
  const { prepare, calls } = preparation()
  const command = draftOf({ counterparty: { id: crypto.randomUUID(), revision: 1, name: "Buyer" } })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([["reference", "drafted"]])
  expect(saved).toHaveLength(1)
})

test("取引先の名称か版が古い下書きは保存しない", async () => {
  const outdated = fake()
  const counterparty = { id: crypto.randomUUID(), revision: 1, name: "Buyer" }
  expect(
    await new RecordJournalEntry(unitContext, {
      ...outdated.store,
      ...preparation().prepare,
    }).execute({
      ...draftOf({ counterparty }),
      ...inputs,
      isCounterpartyCurrent: false,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_counterparty_outdated" })
  expect(outdated.saved).toEqual([])
})

test("再送は保存せずに同じ版を返し、内容が違えば冪等キーの再利用として拒否する", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ replay: { snapshot: draft, revision: 1 }, latest: draft })
  const { prepare, calls } = preparation()
  const key = crypto.randomUUID()
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...JournalEntryEntity.commandOf(draft),
      ...inputs,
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
      ...inputs,
      key,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
  expect(calls).toEqual([])
})

test("古い版を前提にした変更は外部の確認より先に競合として拒否する", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  const stale = { ...JournalEntryEntity.commandOf(draft), change: { type: "revised" as const } }
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...stale,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_entry_revision_conflict" })
  expect([saved, calls]).toEqual([[], []])
})

test("税額を計算できない下書きは保存しない", async () => {
  for (const failure of ["journal_tax_rounding_unset", "journal_tax_invalid"] as const) {
    const { store, saved } = fake()
    const { prepare } = preparation({ tax: new ConflictError(failure) })
    expect(
      await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
        ...draftOf(),
        ...inputs,
        key: crypto.randomUUID(),
      }),
    ).toMatchObject({ constructor: ConflictError, code: failure })
    expect(saved).toEqual([])
  }
})

test("計上は下書きを記録した人と時刻で承認を確かめる", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation({
    approval: approvalFor(JournalEntryEntity.approvalPayloadOf(draft)!),
  })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...postingOf(draft),
      ...inputs,
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([
    ["authorize", 7, preparer, recordedAt],
    ["reference", "posted"],
  ])
  expect(saved[0]!.entry.toSnapshot()).toMatchObject({
    status: "posted",
    prepared_by: preparer,
  })
})

test("締めた期間の日付の仕訳は計上しない", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ latest: draft })
  const { prepare } = preparation({
    closed: true,
    approval: approvalFor(JournalEntryEntity.approvalPayloadOf(draft)!),
  })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...postingOf(draft),
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_period_closed" })
  expect(saved).toEqual([])
})

test("下書きの取消は承認を読まずに保存する", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ latest: draft })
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
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([["reference", "discarded"]])
  expect(saved).toHaveLength(1)
})

test("訂正の仕訳は元の仕訳が見つからなければ拒否する", async () => {
  const { store, saved } = fake()
  const { prepare } = preparation()
  const reversal = draftOf({ corrects: { entry_id: crypto.randomUUID(), kind: "reversal" } })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...reversal,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_correction_invalid" })
  expect(saved).toEqual([])
})
