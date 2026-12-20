import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { prepareJournalTax } from "@/api/http/prepare-journal-tax"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { prepareSystemAttachmentEvidence } from "@/lib/system/operations/prepare-system-attachment-evidence"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"
import type { JournalEntryEntity } from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import { requireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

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
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      { procedure, number, author, submittedAt, accountId: actor.accountId, at: actor.now },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "journal_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "journal_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }

  const tax = prepareJournalTax(actor, disabled)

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
