import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { prepareSystemAttachmentEvidence } from "@/lib/system/operations/prepare-system-attachment-evidence"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { openSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { prepareSystemCaseReadGuard } from "@open-base/core/system/workflow/interface/operations/prepare-system-case-read-guard"
import type { JournalEntryCommand } from "@open-base/core/accounting/journal/domain/entry-command"
import type { JournalEntryEntity } from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import type { JournalTaxPreparation } from "@open-base/core/accounting/journal/application/save-journal-entry"
import { openTaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { openTaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"
import { requireTaxProfileVersion } from "@open-base/core/accounting/tax/interface/queries/require-tax-profile-version"
import { requireCustomerVersion } from "@open-base/core/party/counterparty/interface/queries/require-customer-version"

export type JournalPermission = "journal:read" | "journal:write" | "journal:chart" | "journal:close"

/**
 * 仕訳と帳簿の主体。在籍と仕訳の権限をSystemとCompanyで確かめる。計上、締め、締めの解除は
 * Systemの申請と判断で、本人以外の承認を確かめる。消費税は消費税の公開操作で計算し、取引先と
 * 証憑は各所有者の公開操作で、どれも版の追記と同じバッチで照合する。
 */
export async function prepareJournalActor(c: Context<HonoEnv>, permission: JournalPermission) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("journal:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const procedure = c.env.JOURNAL_APPROVAL_PROCEDURE

  /** 申請番号の承認を、申請の本文を作った人と版を記録した時刻で確かめる。 */
  const authorize = async (number: number, author: string, submittedAt: string) => {
    const unavailable = () => new HTTPException(503, { message: "journal_approval_unavailable" })
    const invalid = () => new HTTPException(409, { message: "journal_approval_invalid" })
    if (!procedure) throw unavailable()
    const { db, accountId, now } = actor
    const env = { DB: db }
    const query = openSystemProposals({ env, visibleCompletionOperationKeys: [null] })
    const initial = await query.findByNumber(number)
    if (initial instanceof Error) throw unavailable()
    if (!initial) throw invalid()
    const guard = await prepareSystemCaseReadGuard(
      { env },
      { caseId: initial.caseId, accountId, at: now },
    )
    if (guard instanceof Error) throw unavailable()
    const proposal = await query.findByNumber(number)
    if (proposal instanceof Error) throw unavailable()
    if (!proposal || proposal.caseId !== initial.caseId || proposal.number !== number)
      throw invalid()
    const decisions = await query.listAttestations(proposal.caseId)
    if (decisions instanceof Error) throw unavailable()
    const approval = ApprovedSubmission.verify({
      proposal,
      decisions,
      author,
      submittedAt,
      procedure,
    })
    if (!approval) throw invalid()
    return { approval, guard: guard(now) }
  }

  /**
   * 借方と貸方の課税の行を、それぞれ一枚の請求書と同じく税率ごとに一回だけ端数処理して計算する。
   * 端数処理を省いた仕訳は自社の登録情報の端数処理を使い、その版が保存の時まで変わらないことを確かめる。
   */
  const tax = async (entry: JournalEntryCommand): Promise<JournalTaxPreparation> => {
    const setting = entry.tax
    if (setting === null) return { result: null, guards: [] }
    if (disabled.includes("tax") || !actor.permissionKeys.has("tax:read"))
      throw new HTTPException(403, { message: "tax_reference_forbidden" })
    const self = setting.rounding === null ? await openTaxRegistrations(actor).self() : null
    const rounding = setting.rounding ?? self?.invoice_rounding ?? null
    if (rounding === null) return "journal_tax_rounding_unset"
    const calculator = openTaxCalculator()
    const calculate = (side: "debit" | "credit") => {
      const indices = entry.lines.flatMap((line, index) =>
        line.side === side && line.tax !== null ? [index] : [],
      )
      if (indices.length === 0) return null
      const result = calculator.invoice({
        currency: "JPY",
        price_basis: setting.price_basis,
        rounding,
        lines: indices.map((index) => {
          const line = entry.lines[index]!
          return { amount_minor: line.amount_minor, ...line.tax }
        }),
      })
      if (typeof result === "string") return "journal_tax_invalid" as const
      const at = (position: number) => indices[position] ?? -1
      return {
        consideration_minor: result.consideration_minor,
        tax_minor: result.tax_minor,
        total_minor: result.total_minor,
        groups: result.groups.map((group) => ({ ...group, lines: group.lines.map(at) })),
        lines: result.lines.map((line) => ({ ...line, index: at(line.index) })),
        rule_versions: [...result.rule_versions],
      }
    }
    const debit = calculate("debit")
    const credit = calculate("credit")
    if (debit === "journal_tax_invalid" || credit === "journal_tax_invalid")
      return "journal_tax_invalid"
    return {
      result: {
        price_basis: setting.price_basis,
        rounding,
        rounding_source: self ? "profile" : "entry",
        profile: self?.profile ?? null,
        debit,
        credit,
      },
      guards: self ? [requireTaxProfileVersion(actor.db, self.profile)] : [],
    }
  }

  /** 取引先の版と名称、新しく結ぶ証憑の添付を、版の追記と同じバッチで確かめる。 */
  const references = async (entry: JournalEntryEntity) => {
    const { counterparty } = entry.snapshot
    const parties = []
    if (entry.checksCounterparty && counterparty) {
      if (disabled.includes("counterparty") || !actor.permissionKeys.has("counterparty:read"))
        throw new HTTPException(403, { message: "counterparty_reference_forbidden" })
      parties.push(
        requireCustomerVersion(actor.db, counterparty.id, counterparty.revision, counterparty.name),
      )
    }
    if (!entry.addedEvidence.length) return parties
    const prepared = await prepareSystemAttachmentEvidence(
      { env: { DB: actor.db } },
      {
        attachmentIds: entry.addedEvidence.map((item) => item.attachment_id),
        ownerAccountId: actor.accountId,
        linkedAttachmentIds: new Set(),
        expected: entry.addedEvidence.map((item) => ({
          id: item.attachment_id,
          sha256: item.sha256,
          fileName: item.file_name,
          contentType: item.content_type,
          byteSize: item.byte_size,
        })),
        at: actor.now,
      },
    )
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable")
        throw new HTTPException(503, { message: "journal_evidence_unavailable" })
      throw new HTTPException(409, { message: "journal_evidence_invalid" })
    }
    return [...parties, ...prepared.guards, ...prepared.effects]
  }

  return { ...actor, authorize, tax, references }
}
