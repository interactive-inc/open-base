import { CompanyAuditEvents } from "@open-base/core/company/audit/interface/operations/company-audit-events"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import { CompanyAuditEventValue } from "@open-base/core/company/audit/domain/values/company-audit-event.value"
import type { SystemJsonValue } from "@open-base/core/system/audit/domain/values/system-json-value.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import type { AuditEventFiltersValue } from "@open-base/core/company/audit/domain/values/audit-event-filters.value"
import { toHttpException } from "@/lib/to-http-exception"
import { auditUnavailable } from "@/api/http/audit/audit-unavailable"
import { hashAuditFilters } from "@/api/http/audit/hash-audit-filters"
import { resolveAuditNow } from "@/api/http/audit/resolve-audit-now"
import { throwAuditRouteError } from "@/api/http/audit/throw-audit-route-error"
import { ForbiddenError } from "@open-base/core/lib/errors"

/** この画面が記録する操作。主体と日時は記録するときに補う。 */
type ManagedAuditInput = Readonly<{
  action: "audit.event.searched" | "audit.event.read" | "audit.event.exported"
  target: Readonly<{ type: "audit_event" | "audit_export"; id: string | null }>
  outcome: "succeeded" | "denied" | "failed"
  reasonCode: string | null
  authorization: SystemJsonValue
  metadata: SystemJsonValue
}>

/**
 * 監査ログルート自身の操作記録と権限ゲート。session の本人情報と注入クロックを補って
 * 監査イベントを追記し、権限が無い場合は denied を記録したうえで 403 を投げる
 */
export class AuditTrail {
  constructor(
    private readonly c: Context & { readonly var: Pick<Variables, "session" | "auditContext"> },
  ) {
    Object.freeze(this)
  }

  /** audit:read が無ければ denied を記録して 403。search/detail 共通のゲート本体。 */
  async requireReadPermission(kind: "search" | "detail", next: () => Promise<void>): Promise<void> {
    let session: CompanySessionValue

    try {
      session = this.sessionOf()
    } catch (error) {
      throwAuditRouteError(error)
    }

    if (session.hasPermission("audit:read")) {
      await next()

      return
    }

    try {
      await this.appendReadDenied(kind)
    } catch (error) {
      throwAuditRouteError(error)
    }

    throw toHttpException(new ForbiddenError("audit read is forbidden", "audit_read_forbidden"))
  }

  /** audit:export が無ければ denied を記録して 403。 */
  async requireExportPermission(next: () => Promise<void>): Promise<void> {
    let session: CompanySessionValue

    try {
      session = this.sessionOf()
    } catch (error) {
      throwAuditRouteError(error)
    }

    if (session.hasPermission("audit:export")) {
      await next()

      return
    }

    try {
      await this.appendExportDenied()
    } catch (error) {
      throwAuditRouteError(error)
    }

    throw toHttpException(new ForbiddenError("audit export is forbidden", "audit_export_forbidden"))
  }

  async appendSearchSucceeded(
    filters: AuditEventFiltersValue,
    requestedLimit: number,
    resultCount: number,
  ): Promise<void> {
    const filterHash = await hashAuditFilters(filters)

    await this.append({
      action: "audit.event.searched",
      target: { type: "audit_event", id: null },
      outcome: "succeeded",
      reasonCode: null,
      authorization: { permission_keys: ["audit:read"] },
      metadata: {
        filter_hash: filterHash,
        requested_limit: requestedLimit,
        result_count: resultCount,
        format: "json",
      },
    })
  }

  async appendReadSucceeded(eventId: string, resultCount: 0 | 1): Promise<void> {
    await this.append({
      action: "audit.event.read",
      target: { type: "audit_event", id: eventId },
      outcome: "succeeded",
      reasonCode: null,
      authorization: { permission_keys: ["audit:read"] },
      metadata: { result_count: resultCount, format: "json" },
    })
  }

  async appendExportSucceeded(filters: AuditEventFiltersValue, resultCount: number): Promise<void> {
    const filterHash = await hashAuditFilters(filters)

    await this.append({
      action: "audit.event.exported",
      target: { type: "audit_export", id: null },
      outcome: "succeeded",
      reasonCode: null,
      authorization: { permission_keys: ["audit:export"] },
      metadata: { filter_hash: filterHash, result_count: resultCount, format: "csv" },
    })
  }

  async appendExportTooLarge(filters: AuditEventFiltersValue): Promise<void> {
    const filterHash = await hashAuditFilters(filters)

    await this.append({
      action: "audit.event.exported",
      target: { type: "audit_export", id: null },
      outcome: "failed",
      reasonCode: "audit_export_too_large",
      authorization: { permission_keys: ["audit:export"] },
      metadata: { filter_hash: filterHash, format: "csv" },
    })
  }

  private sessionOf(): CompanySessionValue {
    const session = this.c.var.session

    if (session === null) {
      throw auditUnavailable(new Error("audit session is missing"))
    }

    return session
  }

  private async append(input: ManagedAuditInput): Promise<void> {
    try {
      const session = this.sessionOf()

      const record = CompanyAuditEventValue.create(
        this.c.var.uuid(),
        {
          ...input,
          actorAccountId: session.accountId,
          actorEmployeeId: session.employeeId,
          now: resolveAuditNow(this.c.env.NOW),
        },
        this.c.var.auditContext,
      )

      await new CompanyAuditEvents(this.c).append(record)
    } catch (error) {
      throw auditUnavailable(error)
    }
  }

  private async appendReadDenied(kind: "search" | "detail"): Promise<void> {
    await this.append({
      action: kind === "search" ? "audit.event.searched" : "audit.event.read",
      target: { type: "audit_event", id: null },
      outcome: "denied",
      reasonCode: "permission_denied",
      authorization: { required_permission_keys: ["audit:read"] },
      metadata: { format: "json" },
    })
  }

  private async appendExportDenied(): Promise<void> {
    await this.append({
      action: "audit.event.exported",
      target: { type: "audit_export", id: null },
      outcome: "denied",
      reasonCode: "permission_denied",
      authorization: { required_permission_keys: ["audit:export"] },
      metadata: { format: "csv" },
    })
  }
}
