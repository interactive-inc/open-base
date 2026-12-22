import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import {
  type JournalEntryContext,
  type JournalEntrySnapshot,
  JournalEntryEntity,
} from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { JournalTaxResult } from "@open-base/core/accounting/journal/lib/journal-tax-rules"
import {
  accountOf,
  approvalFor,
  approver,
  chart,
  draftOf,
  lineOf,
  preparer,
} from "@open-base/core/accounting/journal/test/journal.test-support"

const context = (extra: Partial<JournalEntryContext> = {}): JournalEntryContext => ({
  accountId: preparer,
  approval: null,
  tax: null,
  accounts: chart,
  closed: false,
  original: null,
  ...extra,
})

function saved(
  previous: JournalEntrySnapshot | null,
  command: Readonly<EntryChangeValue>,
  extra: Partial<JournalEntryContext> = {},
) {
  const result = JournalEntryEntity.change(previous, command, context(extra))
  if (result instanceof ApplicationError) {
    throw result
  }
  return result.toSnapshot()
}

function posting(snapshot: JournalEntrySnapshot, number = 7): Readonly<EntryChangeValue> {
  return {
    ...JournalEntryEntity.commandOf(snapshot),
    expected_revision: snapshot.expected_revision + 1,
    status: "posted",
    change: { type: "posted", application_number: number },
    reason: "Approved",
  }
}

const approvalOf = (snapshot: JournalEntrySnapshot, options = {}) =>
  approvalFor(JournalEntryEntity.approvalPayloadOf(snapshot)!, options)

const taxedLine = (amount: number) =>
  lineOf("credit", "400", amount, {
    tax: {
      category: "standard",
      taxed_on: "2027-04-10",
      date_basis: "delivery",
      transitional: null,
    },
  })

function taxSide(index: number, amount: number, tax: number) {
  const rate = { numerator: 10, denominator: 100 }
  return {
    consideration_minor: amount,
    tax_minor: tax,
    total_minor: amount + tax,
    groups: [
      {
        kind: "taxable",
        reduced: false,
        rate,
        rate_percent: 10,
        national_rate: { numerator: 78, denominator: 1000 },
        consideration_minor: amount,
        tax_minor: tax,
        total_minor: amount + tax,
        lines: [index],
      },
    ],
    lines: [
      {
        index,
        category: "standard",
        taxed_on: "2027-04-10",
        date_basis: "delivery",
        transitional: null,
        rule_version: "2027-04-01",
        rate,
        reduced: false,
      },
    ],
    rule_versions: ["2027-04-01"],
  }
}

const taxResult = (extra: Partial<JournalTaxResult> = {}): JournalTaxResult => ({
  price_basis: "exclusive",
  rounding: "floor",
  rounding_source: "entry",
  profile: null,
  debit: null,
  credit: taxSide(1, 1000, 100),
  ...extra,
})

describe("借方と貸方", () => {
  test("合計が一致しない版、正でない金額、安全な整数を超える合計を受け付けない", () => {
    const parse = (lines: EntryChangeValue["lines"]) =>
      EntryChangeValue.schema.safeParse(draftOf({ lines })).success
    expect(parse([lineOf("debit", "100", 1000), lineOf("credit", "400", 1000)])).toBe(true)
    expect(parse([lineOf("debit", "100", 1000), lineOf("credit", "400", 999)])).toBe(false)
    expect(parse([lineOf("debit", "100", 0), lineOf("credit", "400", 0)])).toBe(false)
    expect(parse([lineOf("debit", "100", 1.5), lineOf("credit", "400", 1.5)])).toBe(false)
    expect(parse([lineOf("debit", "100", 1000), lineOf("debit", "400", 1000)])).toBe(false)
    const max = Number.MAX_SAFE_INTEGER
    expect(
      parse([
        lineOf("debit", "100", max),
        lineOf("debit", "100", max),
        lineOf("credit", "400", max),
        lineOf("credit", "400", max),
      ]),
    ).toBe(false)
    expect(EntryChangeValue.schema.safeParse(draftOf({ status: "posted" })).success).toBe(false)
  })

  test("合計をBigIntで足し、借方の合計を版に残す", () => {
    const lines = [
      ...Array.from({ length: 999 }, () => lineOf("debit", "100", 3)),
      lineOf("credit", "400", 2997),
    ]
    expect(saved(null, draftOf({ lines })).total_minor).toBe(2997)
  })
})

describe("勘定科目", () => {
  test("行の科目と補助科目を、仕訳の日付で使える取り消していない最新の版で確かめる", () => {
    const failure = (command: Readonly<EntryChangeValue>, accounts = chart) =>
      JournalEntryEntity.change(null, command, context({ accounts }))
    expect(
      failure(draftOf({ lines: [lineOf("debit", "999", 1), lineOf("credit", "400", 1)] })),
    ).toMatchObject({ constructor: ConflictError, code: "journal_account_invalid" })
    const sub = [lineOf("debit", "130", 1, { sub_account_code: "A01" }), lineOf("credit", "400", 1)]
    expect(failure(draftOf({ lines: sub }))).toBeInstanceOf(JournalEntryEntity)
    expect(failure(draftOf({ lines: sub, entry_date: "2027-05-01" }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_account_invalid",
    })
    expect(failure(draftOf({ entry_date: "2019-12-31" }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_account_invalid",
    })
    const voided = chart.map((account) =>
      account.code === "100"
        ? accountOf("100", "asset", { status: "voided", change: { type: "voided" } })
        : account,
    )
    expect(failure(draftOf(), voided)).toMatchObject({
      constructor: ConflictError,
      code: "journal_account_invalid",
    })
  })
})

describe("下書きと計上", () => {
  test("下書きは訂正でき、元の記録と訂正の対象は変えず、証憑は後ろに足すだけにする", () => {
    const draft = saved(
      null,
      draftOf({ source: { context: "invoice", record_id: "INV-1", revision: 1 } }),
    )
    expect(draft).toMatchObject({ prepared_by: preparer, approval: null, total_minor: 1000 })
    const revise = (extra: Partial<EntryChangeValue>) =>
      JournalEntryEntity.change(
        draft,
        {
          ...JournalEntryEntity.commandOf(draft),
          expected_revision: 1,
          change: { type: "revised" },
          ...extra,
        },
        context({ accountId: approver }),
      )
    const revised = revise({ description: "Changed" })
    if (revised instanceof ApplicationError) {
      throw revised
    }
    expect(revised.preparedBy).toBe(approver)
    expect(revise({ source: null })).toMatchObject({
      constructor: ConflictError,
      code: "invalid_journal_entry_transition",
    })
    expect(revise({ expected_revision: 2 })).toMatchObject({
      constructor: ConflictError,
      code: "journal_entry_revision_conflict",
    })
    const evidence = (index: number) => ({
      attachment_id: crypto.randomUUID(),
      sha256: String(index % 10).repeat(64),
      file_name: `receipt-${index}.pdf`,
      content_type: "application/pdf",
      byte_size: 100,
    })
    const one = revise({ evidence: [evidence(1)] })
    if (one instanceof ApplicationError) {
      throw one
    }
    expect(one.addedEvidence).toHaveLength(1)
    const withEvidence = one.toSnapshot()
    const dropped = JournalEntryEntity.change(
      withEvidence,
      {
        ...JournalEntryEntity.commandOf(withEvidence),
        expected_revision: 2,
        change: { type: "revised" },
        evidence: [],
      },
      context(),
    )
    expect(dropped).toMatchObject({
      constructor: ConflictError,
      code: "invalid_journal_entry_transition",
    })
    const many = revise({ evidence: Array.from({ length: 11 }, (_, index) => evidence(index)) })
    expect(many).toMatchObject({
      constructor: ConflictError,
      code: "invalid_journal_entry_transition",
    })
  })

  test("計上は直前の下書きの版を本文にした本人以外の承認だけで、内容を変えず、締めた期間を拒否する", () => {
    const draft = saved(null, draftOf())
    const command = posting(draft)
    expect(JournalEntryEntity.change(draft, command, context())).toMatchObject({
      constructor: ConflictError,
      code: "journal_approval_invalid",
    })
    expect(
      JournalEntryEntity.change(
        draft,
        command,
        context({ approval: approvalOf(draft, { number: 8 }) }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "journal_approval_invalid" })
    expect(
      JournalEntryEntity.change(
        draft,
        { ...command, description: "Changed" },
        context({ approval: approvalOf(draft) }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_entry_transition" })
    expect(
      JournalEntryEntity.change(
        draft,
        command,
        context({ approval: approvalOf(draft), closed: true }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "journal_period_closed" })
    const stale = saved(draft, {
      ...JournalEntryEntity.commandOf(draft),
      expected_revision: 1,
      change: { type: "revised" },
    })
    expect(
      JournalEntryEntity.change(stale, posting(stale), context({ approval: approvalOf(draft) })),
    ).toMatchObject({ constructor: ConflictError, code: "journal_approval_invalid" })
    const posted = saved(draft, command, { approval: approvalOf(draft), accountId: approver })
    expect(posted).toMatchObject({
      status: "posted",
      prepared_by: preparer,
      approval: { application_number: 7, entry_revision: 1 },
    })
    expect(JournalEntryEntity.approvalPayloadOf(posted)).toBeNull()
    expect(
      JournalEntryEntity.change(
        posted,
        {
          ...JournalEntryEntity.commandOf(posted),
          expected_revision: 2,
          status: "draft",
          change: { type: "revised" },
        },
        context(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "journal_entry_final" })
  })

  test("取り消した下書きは計上せず、取消は内容を変えない", () => {
    const draft = saved(null, draftOf())
    const discard = {
      ...JournalEntryEntity.commandOf(draft),
      expected_revision: 1,
      status: "discarded" as const,
      change: { type: "discarded" as const },
    }
    expect(
      JournalEntryEntity.change(draft, { ...discard, description: "Other" }, context()),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_journal_entry_transition" })
    const discarded = saved(draft, discard, { accounts: [] })
    expect(JournalEntryEntity.change(discarded, posting(discarded), context())).toMatchObject({
      constructor: ConflictError,
      code: "journal_entry_final",
    })
  })
})

describe("消費税", () => {
  const exclusive = (tax: number) =>
    draftOf({
      lines: [
        lineOf("debit", "100", 1000 + tax),
        taxedLine(1000),
        lineOf("credit", "240", tax, { role: "tax" }),
      ],
      tax: { price_basis: "exclusive", rounding: "floor" },
    })

  test("税抜は消費税の行の合計が計算した税額と等しく、税込は課税の行が税込の対価と等しい", () => {
    expect(saved(null, exclusive(100), { tax: taxResult() }).tax_result?.credit?.tax_minor).toBe(
      100,
    )
    const failure = (command: Readonly<EntryChangeValue>, tax: unknown) =>
      JournalEntryEntity.change(null, command, context({ tax }))
    expect(failure(exclusive(99), taxResult())).toMatchObject({
      constructor: ConflictError,
      code: "journal_tax_mismatch",
    })
    expect(failure(exclusive(100), null)).toMatchObject({
      constructor: ConflictError,
      code: "journal_tax_mismatch",
    })
    expect(failure(exclusive(100), { ...taxResult(), extra: true })).toMatchObject({
      constructor: ConflictError,
      code: "journal_tax_mismatch",
    })
    expect(failure(exclusive(100), taxResult({ credit: taxSide(2, 1000, 100) }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_tax_mismatch",
    })
    expect(failure(exclusive(100), taxResult({ debit: taxSide(0, 1000, 100) }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_tax_mismatch",
    })
    expect(failure(exclusive(100), taxResult({ rounding: "ceil" }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_tax_mismatch",
    })
    expect(failure(draftOf(), taxResult())).toMatchObject({
      constructor: ConflictError,
      code: "journal_tax_mismatch",
    })
    const inclusive = draftOf({
      lines: [lineOf("debit", "100", 1100), taxedLine(1100)],
      tax: { price_basis: "inclusive", rounding: "floor" },
    })
    const included = { ...taxSide(1, 1000, 100), total_minor: 1100 }
    expect(
      failure(inclusive, taxResult({ price_basis: "inclusive", credit: included })),
    ).toBeInstanceOf(JournalEntryEntity)
    expect(
      failure(inclusive, taxResult({ price_basis: "exclusive", credit: included })),
    ).toMatchObject({ constructor: ConflictError, code: "journal_tax_mismatch" })
  })

  test("端数処理を省いた仕訳は自社の登録情報の版を残し、計上の版は下書きの税額を引き継ぐ", () => {
    const command = {
      ...exclusive(100),
      tax: { price_basis: "exclusive" as const, rounding: null },
    }
    const profile = { id: crypto.randomUUID(), revision: 3 }
    expect(JournalEntryEntity.change(null, command, context({ tax: taxResult() }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_tax_mismatch",
    })
    const draft = saved(null, command, {
      tax: taxResult({ rounding_source: "profile", profile }),
    })
    const posted = saved(draft, posting(draft), { approval: approvalOf(draft), tax: null })
    expect(posted.tax_result).toEqual(draft.tax_result)
  })
})

describe("訂正", () => {
  const posted = () => {
    const draft = saved(null, draftOf())
    return saved(draft, posting(draft), { approval: approvalOf(draft) })
  }
  const flipped = (snapshot: JournalEntrySnapshot) =>
    snapshot.lines.map((line) => ({
      ...line,
      side: line.side === "debit" ? ("credit" as const) : ("debit" as const),
    }))

  test("取消の仕訳は計上した元の仕訳の貸借を同じ順に入れ替え、一度だけで、取消そのものは取り消さない", () => {
    const original = posted()
    const reversal = draftOf({
      lines: flipped(original),
      corrects: { entry_id: original.id, kind: "reversal" },
    })
    const target = { snapshot: original, reversed: false }
    const attempt = (command: Readonly<EntryChangeValue>, original: typeof target | null) =>
      JournalEntryEntity.change(null, command, context({ original }))
    expect(attempt(reversal, target)).toBeInstanceOf(JournalEntryEntity)
    expect(attempt(reversal, null)).toMatchObject({
      constructor: ConflictError,
      code: "journal_correction_invalid",
    })
    expect(attempt(reversal, { ...target, reversed: true })).toMatchObject({
      constructor: ConflictError,
      code: "journal_correction_invalid",
    })
    expect(attempt({ ...reversal, lines: [...reversal.lines].reverse() }, target)).toMatchObject({
      constructor: ConflictError,
      code: "journal_correction_invalid",
    })
    const draftOriginal = saved(null, draftOf())
    expect(attempt(reversal, { snapshot: draftOriginal, reversed: false })).toMatchObject({
      constructor: ConflictError,
      code: "journal_correction_invalid",
    })
    const reversed = saved(null, reversal, { original: target })
    const ofReversal = draftOf({
      lines: flipped(reversed),
      corrects: { entry_id: reversed.id, kind: "reversal" },
    })
    expect(
      attempt(ofReversal, { snapshot: { ...reversed, status: "posted" }, reversed: false }),
    ).toMatchObject({ constructor: ConflictError, code: "journal_correction_invalid" })
  })

  test("新しい仕訳は下書きにでき、元の仕訳の取消を計上した後にだけ計上する", () => {
    const original = posted()
    const replacement = saved(
      null,
      draftOf({ corrects: { entry_id: original.id, kind: "replacement" } }),
      { original: { snapshot: original, reversed: false } },
    )
    const command = posting(replacement)
    const approval = approvalOf(replacement)
    expect(
      JournalEntryEntity.change(
        replacement,
        command,
        context({ approval, original: { snapshot: original, reversed: false } }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "journal_replacement_unreversed" })
    expect(
      JournalEntryEntity.change(
        replacement,
        command,
        context({ approval, original: { snapshot: original, reversed: true } }),
      ),
    ).toBeInstanceOf(JournalEntryEntity)
  })
})
