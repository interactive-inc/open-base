import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import {
  companyBootstrapReceipts,
  companyProfileChangeReceipts,
} from "@open-base/core/database/schema/company/organization/receipts"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type ProfileChangeReceipt = Readonly<{
  organizationId: string
  commandId: string
  fingerprint: string
  actorAccountId: string
  organizationRevision: number
  declarationJson: string
  sourceJson: string
  recordedAt: number
}>
type BootstrapReceipt = Readonly<{
  commandId: string
  actorAccountId: string
  fingerprint: string
  employeeId: string
  organizationRevision: number
  declarationJson: string
  recordedAt: number
}>

/** 会社の初期構築と基本情報更新の再送照合用に、同じバッチへ記録する。 */
export class OrganizationReceiptsAdapter {
  constructor(private readonly c: Context) {}
  prepareRecordProfileChange(receipt: ProfileChangeReceipt): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyProfileChangeReceipts}
        (organization_id, command_id, fingerprint, actor_account_id, organization_revision, declaration_json, source_json, recorded_at)
        VALUES (${receipt.organizationId}, ${receipt.commandId}, ${receipt.fingerprint}, ${receipt.actorAccountId},
          ${receipt.organizationRevision}, ${receipt.declarationJson}, ${receipt.sourceJson}, ${receipt.recordedAt})`,
    )
  }

  prepareRecordBootstrapReceipt(receipt: BootstrapReceipt): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyBootstrapReceipts}
        (command_id, organization_id, actor_account_id, fingerprint, employee_id, organization_revision, declaration_json, recorded_at)
        VALUES (${receipt.commandId}, ${CompanyOrganizationIdValue.DEFAULT}, ${receipt.actorAccountId}, ${receipt.fingerprint},
          ${receipt.employeeId}, ${receipt.organizationRevision}, ${receipt.declarationJson}, ${receipt.recordedAt})`,
    )
  }
}
