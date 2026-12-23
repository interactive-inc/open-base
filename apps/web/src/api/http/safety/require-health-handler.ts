import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { ApplicationError } from "@open-base/core/lib/errors"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { ResolveHealthHandlerService } from "@open-base/core/safety/health/domain/services/resolve-health-handler.service"
import { HealthDesignationReadAdapter } from "@open-base/core/safety/health/infrastructure/adapters/health-designation-read.adapter"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"

const resolveHealthHandlerService = new ResolveHealthHandlerService()

/**
 * 健康の記録を読み書きする担当者の主体。`withRevisionAccess` に渡して使う。通常の権限の外にある拒否で、ロール、技術的な
 * 権限、管理者、監査の閲覧、例外の権限を根拠にしない。人の本人のサインインのセッションで、今日在籍し、受諾して解除して
 * いない指定を持つ従業員だけを通す。資格と指定が読み書きの時にも変わっていないことを同じバッチで確かめる。拒否は閲覧の
 * 記録に残し、残せなければ503を返す。評価できなければ拒否する。
 */
export async function requireHealthHandler(
  c: Context<HonoEnv>,
  action: "listed" | "read" | "recorded" | "audit_read",
) {
  c.header("Cache-Control", "no-store")
  const session = c.var.session
  const authentication = c.var.bearerReadAuthentication
  const now = c.var.now()
  const requestId = c.var.auditContext.requestId
  if (!session || !authentication || authentication.accountId !== session.accountId) {
    throw new HTTPException(403, { message: "human_session_required" })
  }
  const today = c.var.businessDateOf(now.toISOString())
  const deny = async (): Promise<never> => {
    try {
      await new HealthAccessEventRepository(c)
        .prepare({
          accountId: session.accountId,
          requestId,
          occurredAt: now,
          action,
          outcome: "denied",
          scope: null,
          subjectEmployeeId: null,
          records: [],
        })
        .run()
    } catch {
      throw new HTTPException(503, { message: "health_audit_unavailable" })
    }
    throw new HTTPException(403, { message: "health_handler_required" })
  }
  const proof = await new AuthorizeSystemRead(c).execute({ authentication, at: now })
  if (proof instanceof Error) {
    throw new HTTPException(503, { message: "authorization_unavailable" })
  }
  if (proof === null) {
    return deny()
  }
  const companyGuard = await new CompanyAuthoritySnapshotGuard(c).execute({
    accountIds: [session.accountId],
    employeeCodes: [],
  })
  const people = await new CompanyEmployeeDirectory(c).findForAccountIds([session.accountId])
  if (companyGuard instanceof Error || people instanceof Error) {
    throw new HTTPException(503, { message: "employment_unavailable" })
  }
  const employee = people.find((person) => person.accountId === session.accountId)?.employee
  const activeEmployee =
    employee !== undefined &&
    employee.id === session.employeeId &&
    employee.employment?.status === "ACTIVE"
  const designations = new HealthDesignationReadAdapter(c)
  const grant = resolveHealthHandlerService.resolveHealthHandler({
    human: c.var.resolveOperationPrincipal() === "human",
    machine: authentication.machineCredentialId !== null,
    activeEmployee,
    designations: activeEmployee ? await designations.latestFor(employee.id) : [],
  })
  if (grant instanceof ApplicationError) {
    return deny()
  }
  const assertions = proof.assertions(now)
  if (assertions instanceof Error) {
    throw new HTTPException(403, { message: "authorization_changed" })
  }
  return {
    scopes: grant.scopes,
    /** 理由、所見の有無、意見、措置を暗号化し開く鍵。無いか違えば、読み書きは503になる。 */
    contents: JsonSealer.fromEnv(c.env.HEALTH_RECORD_KEYS, "HEALTH_RECORD_KEYS"),
    today,
    guards: [...assertions, companyGuard, designations.requireEffective(grant.designationIds)],
    accountId: session.accountId,
    requestId,
    now,
    disclose: async () => {},
    // 健康の記録の読み書きはSystemの監査に残さない。閲覧の記録の行はRepositoryが作る。
    audit: (): never => {
      throw new Error("health_audit_required")
    },
  }
}
