import { openSystemHumanOperationAuthorization } from "@open-base/core/system/authorization/interface/operations/open-system-human-operation-authorization"
import { prepareSystemReadAuthorization } from "@open-base/core/system/authorization/interface/operations/prepare-system-read-authorization"
import { openSystemAuditDisclosureRead } from "@open-base/core/system/audit/interface/operations/open-system-audit-disclosure-read"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/definitions/system-read-authentication.definition"
import { PreservedRecordDisclosureDeniedError } from "@open-base/core/system/record/domain/errors"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/domain/catalogs/iam/system-feature-permission.catalog"

type Context = SystemD1Context &
  Readonly<{
    authentication: SystemReadAuthentication
    purpose: string
  }>

/** 原文出力・承認履歴・人の保全参照・目的付き監査出力の資格を同時に要求する。 */
export class PreparePreservedRecordDossierAuthorizationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(at: Date) {
    const authentication = this.c.authentication
    const read = await prepareSystemReadAuthorization({
      database: this.c.env.DB,
      authentication: authentication,
      at: at,
    })
    if (read instanceof Error) return read
    if (
      read === null ||
      !read.permissionKeys.has(SystemFeaturePermission.RECORD_EXPORT.key) ||
      !read.permissionKeys.has(SystemFeaturePermission.PROCEDURE_READ.key)
    )
      return new PreservedRecordDisclosureDeniedError()
    const human = await openSystemHumanOperationAuthorization(this.c).prepare({
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      sessionFamilyId: authentication.sessionFamilyId,
      permissions: ["system:admin"],
      now: at,
    })
    if (human instanceof Error) return human
    if (human === "forbidden") return new PreservedRecordDisclosureDeniedError()
    const audit = await openSystemAuditDisclosureRead(this.c).prepare({
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      sessionFamilyId: authentication.sessionFamilyId,
      permission: SystemFeaturePermission.AUDIT_EXPORT.key,
      purpose: this.c.purpose,
      now: at,
    })
    if (audit instanceof Error) {
      if (audit.kind === "forbidden") return new PreservedRecordDisclosureDeniedError()
      return audit
    }
    return Object.freeze({
      permissionKeys: read.permissionKeys,
      auditDisclosure: audit,
      assertions: (now: Date) => {
        const assertions = read.assertions(now)
        if (assertions instanceof Error) return assertions
        return [
          ...assertions,
          ...human.assertions,
          ...audit.assertions,
          toD1Statement(
            this.c.env.DB,
            sql`WITH evaluation AS (
            SELECT max(${now.getTime()}, CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER)) AS at
          ) SELECT CASE WHEN NOT EXISTS (
            SELECT 1 FROM system_audit_disclosure_policy_revisions p
            JOIN system_audit_events a ON a.event_id = p.audit_event_id
            WHERE p.scope IN ('*', ${authentication.accountId}) AND p.revision = (
              SELECT MAX(revision) FROM system_audit_disclosure_policy_revisions latest WHERE latest.scope = p.scope
            ) AND json_extract(a.after_json, '$.enabled') = 1
              AND json_extract(a.after_json, '$.expiresAt') IS NOT NULL
              AND round((julianday(json_extract(a.after_json, '$.expiresAt')) - 2440587.5) * 86400000) <= (SELECT at FROM evaluation)
          ) THEN 1 ELSE json_extract('{}', 'record_dossier_audit_disclosure_expired') END`,
          ),
        ]
      },
    })
  }
}
