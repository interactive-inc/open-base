import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@/contexts/company/ledger/domain/definitions/company-organization-identity.definition"

/** 会社の初期構築と基本情報更新の再送照合用に、同じバッチへ記録する。 */
export class OrganizationReceiptsAdapter {
  constructor(private readonly c: D1Database) {}
  prepareRecordProfileChange(): D1PreparedStatement {
    return this.c.prepare(`INSERT INTO company_profile_change_receipts
        (organization_id, command_id, fingerprint, actor_account_id, organization_revision, declaration_json, source_json, recorded_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`)
  }

  prepareRecordBootstrapReceipt(): D1PreparedStatement {
    return this.c.prepare(`INSERT INTO company_bootstrap_receipts
        (command_id, organization_id, actor_account_id, fingerprint, employee_id, organization_revision, declaration_json, source_json, recorded_at)
        VALUES (?1, '${COMPANY_DEFAULT_ORGANIZATION_ID}', ?2, ?3, ?4, 3, ?5, ?6, ?7)`)
  }
}
