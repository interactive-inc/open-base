import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { JournalEntryRepository } from "@open-base/core/ledger/journal/infrastructure/repositories/journal-entry.repository"
import { expect, test } from "vitest"
import { JournalEntryReferenceAdapter } from "@open-base/core/ledger/journal/infrastructure/adapters/journal-entry-reference.adapter"
import { RecordJournalEntry } from "@open-base/core/ledger/journal/application/record-journal-entry"
import { JournalEntryEntity } from "@open-base/core/ledger/journal/domain/entities/journal-entry.entity"
import { EntryChangeValue } from "@open-base/core/ledger/journal/domain/values/entry-change.value"
import {
  submissionFor,
  approver,
  chart,
  draftOf,
  preparer,
} from "@open-base/core/ledger/journal/test/journal.test-support"

type Fields = ConstructorParameters<typeof EntryChangeValue>[0]

const recordedAt = "2027-04-10T00:00:00Z"
const inputs = {
  accountId: preparer,
  procedure: "journal_review@1",
  submission: null,
  isCounterpartyCurrent: true,
  areOrganizationsActive: true,
  areProjectsKnown: true,
}

function fake(
  state: {
    replay?: JournalEntryEntity
    latest?: JournalEntryEntity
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
        return { id: entry.id, revision: entry.revision }
      },
    }),
  }
  return { store, saved }
}

function preparation(
  state: {
    tax?: ConflictError
    closed?: boolean
  } = {},
) {
  const calls: unknown[][] = []
  const prepare = {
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

function savedDraft(fields: Fields = draftOf()) {
  const entity = JournalEntryEntity.open(new EntryChangeValue(fields), {
    accountId: preparer,
    tax: null,
    accounts: chart,
    original: null,
  })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity
}

function postingOf(draft: JournalEntryEntity): Fields {
  return {
    ...draft.version,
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
  const draft = savedDraft()
  const { store, saved } = fake({ replay: draft, latest: draft })
  const { prepare, calls } = preparation()
  const key = crypto.randomUUID()
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...draft.version,
      ...inputs,
      key,
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...draft.version,
      description: "Other",
      ...inputs,
      key,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
  expect(calls).toEqual([])
})

test("古い版を前提にした変更は外部の確認より先に競合として拒否する", async () => {
  const draft = savedDraft()
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  const stale = { ...draft.version, change: { type: "revised" as const } }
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
  const draft = savedDraft()
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...postingOf(draft),
      ...inputs,
      submission: submissionFor(draft.approvalPayload!),
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([["reference", "posted"]])
  expect(saved[0]!.entry).toMatchObject({
    version: { status: "posted" },
    preparedBy: preparer,
  })
})

test("下書きを記録した人以外が申請した承認は、自分の版にするように別の理由で断る", async () => {
  const draft = savedDraft()
  const { store, saved } = fake({ latest: draft })
  const { prepare } = preparation()
  const submission = submissionFor(draft.approvalPayload!)
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...postingOf(draft),
      ...inputs,
      submission: {
        ...submission,
        proposal: { ...submission.proposal, createdByAccountId: crypto.randomUUID() },
      },
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_applicant_not_preparer" })
  expect(saved).toEqual([])
})

test("締めた期間の日付の仕訳は計上しない", async () => {
  const draft = savedDraft()
  const { store, saved } = fake({ latest: draft })
  const { prepare } = preparation({
    closed: true,
  })
  expect(
    await new RecordJournalEntry(unitContext, { ...store, ...prepare }).execute({
      ...postingOf(draft),
      ...inputs,
      submission: submissionFor(draft.approvalPayload!),
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_period_closed" })
  expect(saved).toEqual([])
})

test("下書きの取消は承認を読まずに保存する", async () => {
  const draft = savedDraft()
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  const discard: Fields = {
    ...draft.version,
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
