import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { ResolveWhistleblowingHandlerService } from "@open-base/core/compliance/whistleblowing/domain/services/resolve-whistleblowing-handler.service"
import { WhistleblowingDesignationReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"
import { WhistleblowingExclusionReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import {
  WhistleblowingAccessEventRepository,
  type WhistleblowingHandlerContext,
} from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import type { WhistleblowingContentContext } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { whistleblowingContents } from "@/api/http/compliance/whistleblowing-contents"
import { ApplicationError } from "@open-base/core/lib/errors"

const resolveWhistleblowingHandlerService = new ResolveWhistleblowingHandlerService()

/** 担当者の読み書きの種類。拒否もこの種類で通報の監査に残す。 */
type WhistleblowingHandlerAction = Parameters<WhistleblowingHandlerContext["record"]>[0]

/**
 * 担当者の読み書きの文脈。通常の権限の外にある拒否で、ロール、技術的な権限、管理者、監査の閲覧、例外の権限を
 * 根拠にしない。人の本人のサインインのセッションで、今日在籍し、受諾して解除していない指定を持つ従業員だけを
 * 通す。通報を指す要求は、担当者がその通報から外されていないことも求める。資格、指定、除外が読み書きの時にも
 * 変わっていないことを同じバッチで確かめる。拒否は通報の監査に残す。評価できなければ拒否する。
 */
export async function requireWhistleblowingHandler(
  c: Context<HonoEnv>,
  action: WhistleblowingHandlerAction,
  reportId: string | null = null,
): Promise<
  WhistleblowingHandlerContext &
    WhistleblowingContentContext & { today: string; decidedByHuman: true }
> {
  c.header("Cache-Control", "no-store")
  const session = c.var.session
  const authentication = c.var.bearerReadAuthentication
  const now = c.var.now()
  const db = c.env.DB
  const requestId = c.var.auditContext.requestId
  if (!session || !authentication || authentication.accountId !== session.accountId) {
    throw new HTTPException(403, { message: "human_session_required" })
  }
  const today = c.var.businessDateOf(now.toISOString())
  const events = new WhistleblowingAccessEventRepository(c)
  const deny = async (
    actor: "other" | "handler" = "other",
    message = "whistleblowing_handler_required",
  ): Promise<never> => {
    try {
      await events
        .prepare({
          actor,
          accountId: session.accountId,
          requestId,
          occurredAt: now,
          occurredOn: today,
          action,
          outcome: "denied",
          reportId,
          records: [],
        })
        .run()
    } catch {
      throw new HTTPException(503, { message: "whistleblowing_audit_unavailable" })
    }
    throw new HTTPException(message === "whistleblowing_handler_required" ? 403 : 404, {
      message,
    })
  }
  const authorization = new AuthorizeSystemRead(c)
  const proof = await authorization.execute({ authentication, at: now })
  if (proof instanceof Error) {
    throw new HTTPException(503, { message: "authorization_unavailable" })
  }
  if (proof === null) {
    return deny()
  }
  const authoritySnapshot = new CompanyAuthoritySnapshotGuard(c)
  const companyGuard = await authoritySnapshot.execute({
    accountIds: [session.accountId],
    employeeCodes: [],
  })
  const directory = new OpenCompanyEmployeeDirectory(c)
  const people = await directory.findForAccountIds([session.accountId])
  if (companyGuard instanceof Error || people instanceof Error) {
    throw new HTTPException(503, { message: "employment_unavailable" })
  }
  const employee = people.find((person) => person.accountId === session.accountId)?.employee
  const activeEmployee =
    employee !== undefined &&
    employee.id === session.employeeId &&
    employee.employment?.status === "ACTIVE"
  const designations = new WhistleblowingDesignationReadAdapter(c)
  const grant = resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
    human: c.var.resolveOperationPrincipal() === "human",
    machine: authentication.machineCredentialId !== null,
    activeEmployee,
    designations: activeEmployee ? await designations.latestFor(employee.id) : [],
  })
  if (grant instanceof ApplicationError || employee === undefined) {
    return deny()
  }
  const employeeId = String(employee.id)
  // 通報を指す要求は、担当者がその通報から外されていれば、無い通報と同じく見つからないとし、拒否を残す。
  // 外されたことが読み書きの間に記録されたときは、同じバッチの文が読み書きを取り消す。
  const exclusions = new WhistleblowingExclusionReadAdapter(c)
  if (reportId !== null) {
    const excluded = await exclusions.isExcluded(reportId, employeeId).catch(() => null)
    if (excluded === null) {
      throw new HTTPException(503, { message: "whistleblowing_exclusion_unavailable" })
    }
    if (excluded) {
      return deny("handler", "whistleblowing_report_not_found")
    }
  }
  const assertions = proof.assertions(now)
  if (assertions instanceof Error) {
    throw new HTTPException(403, { message: "authorization_changed" })
  }
  return {
    db,
    ...whistleblowingContents(c),
    guards: [
      ...assertions,
      companyGuard,
      designations.requireEffective(grant.designationIds),
      ...(reportId === null ? [] : [exclusions.requireNotExcluded(reportId, employeeId)]),
    ],
    accountId: session.accountId,
    employeeId,
    requestId,
    now,
    today,
    decidedByHuman: true,
    kinds: [...grant.kinds],
    record: (recorded, id, records) =>
      events.prepare({
        actor: "handler",
        accountId: session.accountId,
        requestId,
        occurredAt: now,
        occurredOn: today,
        action: recorded,
        outcome: "succeeded",
        reportId: id,
        records,
      }),
  }
}
