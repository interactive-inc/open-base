import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationReceiptsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization-receipts.adapter"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { z } from "zod"
import type { OrganizationProfileChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-profile-change.entity"
import {
  CompanyConflictError,
  CompanyUnavailableError,
  CompanyValidationError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { D1OrganizationProfileAdapter } from "@open-base/core/company/organization/infrastructure/adapters/d1-organization-profile.adapter"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { sql } from "drizzle-orm"
import { companyProfileChangeReceipts } from "@open-base/core/database/schema/company/organization/receipts"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Result = Readonly<{ organizationRevision: number; replayed: boolean }>
const receiptSchema = z.object({
  fingerprint: z.string().nullable(),
  organization_revision: z.number().int().positive().nullable(),
})

/** 表示した会社情報を再検査し、公開履歴・監査・変更前情報・再送結果を同時に保存する。 */
export class OrganizationProfileChangeRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async change(command: OrganizationProfileChangeEntity): Promise<Result | CompanyOperationError> {
    const canonical = CanonicalSystemJsonValue.create({
      commandId: command.commandId,
      actorAccountId: command.actorAccountId,
      name: command.name,
      representativeName: command.representativeName,
      locale: command.locale,
      timeZone: command.timeZone,
      fiscalYearStartMonth: command.fiscalYearStartMonth,
      ...(command.address === undefined ? {} : { address: command.address }),
      ...(command.phone === undefined ? {} : { phone: command.phone }),
      version: { ...command.version },
      reason: command.reason,
      observedOn: null,
      recordedAt: null,
    })

    if (canonical instanceof Error) {
      return this.unavailable(canonical)
    }

    const fingerprint = await toSha256Hex(canonical.toString())

    try {
      const previous = await this.replay(command, fingerprint)

      if (previous !== null) {
        return previous
      }

      const written = await this.persist(command, fingerprint, canonical.toString()).catch(
        (cause: unknown) => this.unavailable(cause),
      )

      if (!(written instanceof Error)) {
        return written
      }

      const raced = await this.replay(command, fingerprint)

      if (raced !== null) {
        return raced
      }

      const profile = await new D1OrganizationProfileAdapter(this.c).find(
        command.version.organizationId,
        command.version.effectiveOn,
      )

      if (
        !(profile instanceof Error) &&
        (profile === null ||
          profile.version.sourceFingerprint !== command.version.sourceFingerprint)
      ) {
        return this.conflict()
      }

      return written
    } catch (cause) {
      return this.unavailable(cause)
    }
  }
  private async persist(
    command: OrganizationProfileChangeEntity,
    fingerprint: string,
    declaration: string,
  ): Promise<Result | CompanyOperationError> {
    if (command.observedOn !== command.version.effectiveOn) {
      return this.conflict()
    }

    const profiles = new D1OrganizationProfileAdapter(this.c)
    const profile = await profiles.find(command.version.organizationId, command.version.effectiveOn)

    if (profile instanceof Error) {
      return this.unavailable(profile)
    }

    if (
      profile === null ||
      profile.version.sourceFingerprint !== command.version.sourceFingerprint ||
      profile.version.organizationRevision !== command.version.organizationRevision ||
      profile.version.resourceId !== command.version.resourceId ||
      profile.version.resourceRevision !== command.version.resourceRevision ||
      profile.version.effectiveTo !== command.version.effectiveTo
    ) {
      return this.conflict()
    }

    const change = command.toResourceChange(profile)

    if (change instanceof Error) {
      return new CompanyValidationError(
        "会社情報の変更が不正です",
        "invalid_organization_profile",
        { cause: change },
      )
    }

    const journals = new CompanyResourceJournal(this.c)
    const journal = await journals.prepare(change)

    if (journal instanceof Error) {
      return journal instanceof CompanyConflictError ? this.conflict() : this.unavailable(journal)
    }

    const organizationRevision = command.version.organizationRevision + 1

    const statements = [
      ...this.c.var.revisions.access.guards,
      profiles.prepareGuard(profile),
      ...journal.statements,
      new OrganizationReceiptsAdapter(this.c).prepareRecordProfileChange({
        organizationId: command.version.organizationId,
        commandId: command.commandId,
        fingerprint,
        actorAccountId: command.actorAccountId,
        organizationRevision,
        declarationJson: declaration,
        sourceJson: profile.sourceJson,
        recordedAt: command.recordedAt,
      }),
      journal.commit,
      ...journals.audit(change),
    ]

    const results = await this.c.env.DB.batch(statements)

    if (results.length !== statements.length || results.some((result) => !result.success)) {
      return this.unavailable(new Error("company profile batch did not succeed"))
    }

    return { organizationRevision, replayed: false }
  }
  private async replay(
    command: OrganizationProfileChangeEntity,
    fingerprint: string,
  ): Promise<Result | CompanyConflictError | null> {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT profile.fingerprint, profile.organization_revision
      FROM company_command_receipts AS command
      LEFT JOIN ${companyProfileChangeReceipts} AS profile
        ON profile.organization_id = command.organization_id AND profile.command_id = command.command_id
      WHERE command.organization_id = ${command.version.organizationId} AND command.command_id = ${command.commandId}`,
    ).first()

    if (row === null) {
      return null
    }

    const receipt = receiptSchema.parse(row)

    if (receipt.fingerprint !== fingerprint || receipt.organization_revision === null) {
      return this.conflict()
    }

    return { organizationRevision: receipt.organization_revision, replayed: true }
  }
  private conflict() {
    return new CompanyConflictError(
      "会社情報が変わっています。表示を更新して確認してください",
      "organization_profile_conflict",
    )
  }
  private unavailable(cause: unknown) {
    return new CompanyUnavailableError(
      "会社情報を保存できません",
      "organization_profile_unavailable",
      { cause },
    )
  }
}
