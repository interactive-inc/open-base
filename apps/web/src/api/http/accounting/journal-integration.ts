import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { calculateJournalTax } from "@/api/http/accounting/journal-tax-calculation"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"
import type { JournalEntryEntity } from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import { RequireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

/**
 * 仕訳と帳簿の主体。在籍と仕訳の権限をSystemとCompanyで確かめる。計上、締め、締めの解除は
 * Systemの申請と判断で、本人以外の承認を確かめる。消費税は消費税の公開操作で計算し、取引先と
 * 証憑は各所有者の公開操作で、どれも版の追記と同じバッチで照合する。
 */
export class JournalIntegration {
  private readonly disabled: ReturnType<typeof resolveDisabledFeatureKeys>
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    this.disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })
  }
  get accountId() {
    return this.actor.accountId
  }
  get tax() {
    return calculateJournalTax(this.c, this.actor, this.disabled)
  }

  /** 申請番号の承認を、申請の本文を作った人と版を記録した時刻で確かめる。 */
  readonly authorize = async (number: number, author: string, submittedAt: string) => {
    return this.c.var.verifyApproval({
      subject: "journal",
      procedure: this.c.env.JOURNAL_APPROVAL_PROCEDURE,
      number,
      author,
      submittedAt,
      accountId: this.actor.accountId,
      at: this.actor.now,
    })
  }

  /** 取引先の版と名称、新しく結ぶ証憑の添付を、版の追記と同じバッチで確かめる。 */
  readonly references = async (entry: JournalEntryEntity) => {
    const { counterparty } = entry
    const parties = []
    if (entry.checksCounterparty && counterparty) {
      if (
        this.disabled.includes("counterparty") ||
        !this.actor.permissionKeys.has("counterparty:read")
      ) {
        throw new HTTPException(403, { message: "counterparty_reference_forbidden" })
      }
      parties.push(
        new RequireCustomerVersion(this.c).execute({
          id: counterparty.id,
          revision: counterparty.revision,
          name: counterparty.name,
        }),
      )
    }
    if (!entry.addedEvidence.length) {
      return parties
    }
    const evidenceReader = new SystemAttachmentEvidence(this.c)
    const prepared = await evidenceReader.prepare({
      attachmentIds: entry.addedEvidence.map((item) => item.attachment_id),
      ownerAccountId: this.actor.accountId,
      linkedAttachmentIds: new Set(),
      expected: entry.addedEvidence.map((item) => ({
        id: item.attachment_id,
        sha256: item.sha256,
        fileName: item.file_name,
        contentType: item.content_type,
        byteSize: item.byte_size,
      })),
      at: this.actor.now,
    })
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable") {
        throw new HTTPException(503, { message: "journal_evidence_unavailable" })
      }
      throw new HTTPException(409, { message: "journal_evidence_invalid" })
    }
    return [...parties, ...prepared.guards, ...prepared.effects]
  }
}
