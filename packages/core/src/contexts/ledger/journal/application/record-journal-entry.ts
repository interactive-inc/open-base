import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { JournalEntryRepository } from "@open-base/core/ledger/journal/infrastructure/repositories/journal-entry.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { JournalEntryReferenceAdapter } from "@open-base/core/ledger/journal/infrastructure/adapters/journal-entry-reference.adapter"
import { JournalEntryEntity } from "@open-base/core/ledger/journal/domain/entities/journal-entry.entity"
import { EntryChangeValue } from "@open-base/core/ledger/journal/domain/values/entry-change.value"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"

type Deps = Readonly<{
  journalEntryRepository: JournalEntryRepository
  journalEntryReferenceAdapter: JournalEntryReferenceAdapter
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  fiscal_transfer?:
    | { from: string; to: string; equity_code: string; last_posting_number: number }
    | undefined
  organization_id?: string | undefined
  entry_date: string
  description: string
  counterparty: { id: string; revision: number; name: string } | null
  lines: {
    side: "debit" | "credit"
    account_code: string
    sub_account_code: string | null
    amount_minor: number
    role: "tax" | "amount"
    tax: {
      category: string
      taxed_on: string
      date_basis: string
      transitional: Record<string, string> | null
    } | null
    memo: string | null
    /** この行の費用や収益が属する案件。 */
    project_id?: string | undefined
    /** 仕訳の部門と違う部門に付ける行の部門。 */
    organization_id?: string | undefined
  }[]
  tax: {
    price_basis: "inclusive" | "exclusive"
    rounding: "floor" | "ceil" | "half_up" | null
  } | null
  source: { context: string; record_id: string; revision: number } | null
  corrects: { entry_id: string; kind: "reversal" | "replacement" } | null
  evidence: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  status: "draft" | "discarded" | "posted"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "posted"; application_number: number }
    | { type: "discarded" }
  reason: string
  key: string
  accountId: string
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 下書きと訂正の版で取引先を指すとき、取引先の名称と版が最新か。 */
  isCounterpartyCurrent: boolean
  /** 仕訳と行が指す部門が、どれも仕訳の日付で有効か。部門を指す下書きと訂正の版で使う。 */
  areOrganizationsActive: boolean
  /** 行が指す案件が、全て記録されていて見られるか。前の版に無い案件を指す下書きと訂正の版で使う。 */
  areProjectsKnown: boolean
  sourceGuard?: Parameters<JournalEntryRepository["save"]>[2]
}>

/** 仕訳の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordJournalEntry {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new EntryChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      entry_date: props.entry_date,
      organization_id: props.organization_id,
      fiscal_transfer: props.fiscal_transfer,
      description: props.description,
      counterparty: props.counterparty,
      lines: props.lines,
      tax: props.tax,
      source: props.source,
      corrects: props.corrects,
      evidence: props.evidence,
      status: props.status,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.journalEntryRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("journal_entry_revision_conflict")
    }

    if (
      !loaded.latest &&
      (command.source?.context === "revenue_month" ||
        command.source?.context === "revenue_month_void")
    ) {
      return new ConflictError("journal_source_reserved")
    }

    const approval =
      props.change.type === "posted" && loaded.latest && loaded.recordedAt
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author: loaded.latest.preparedBy,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("journal_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      // 元の記録から起きた下書きは、記録した人の版になる。経理が自分の版にせずに申請すると、ここで断る。
      if (
        props.submission !== null &&
        !(props.submission instanceof ApplicationError) &&
        props.submission.proposal.createdByAccountId !== loaded.latest?.preparedBy
      ) {
        return new ConflictError("journal_applicant_not_preparer", undefined, { cause: approval })
      }

      return new ConflictError("journal_approval_invalid", undefined, { cause: approval })
    }

    if (command.isDraft && command.organizationIds.length > 0 && !props.areOrganizationsActive) {
      return new ConflictError("journal_organization_unavailable")
    }

    if (
      command.isDraft &&
      command.addsProjectTo(loaded.latest?.version ?? null) &&
      !props.areProjectsKnown
    ) {
      return new ConflictError("journal_project_unavailable")
    }

    const reference = await this.deps.journalEntryReferenceAdapter.execute({ entry: command })

    if (reference instanceof ApplicationError) {
      return reference
    }

    const entry = loaded.latest
      ? loaded.latest.change(command, {
          accountId: props.accountId,
          approval,
          tax: reference.tax,
          accounts: reference.accounts,
          closed: reference.closed,
          original: reference.original,
        })
      : JournalEntryEntity.open(command, {
          accountId: props.accountId,
          tax: reference.tax,
          accounts: reference.accounts,
          original: reference.original,
        })

    if (entry instanceof ApplicationError) {
      return entry
    }

    if (entry.checksCounterparty && !props.isCounterpartyCurrent) {
      return new ConflictError("journal_counterparty_outdated")
    }

    return this.deps.journalEntryRepository.save(entry, props.key, props.sourceGuard)
  }
}
