import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { ResolveWhistleblowingHandlerService } from "@open-base/core/compliance/whistleblowing/domain/services/resolve-whistleblowing-handler.service"
import { SuppressWhistleblowingSummaryService } from "@open-base/core/compliance/whistleblowing/domain/services/suppress-whistleblowing-summary.service"
import { readCompanyOrganizationProfile } from "@/lib/company/operations/read-company-organization-profile"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WhistleblowingDesignationReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"
import { WhistleblowingExclusionReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import {
  WhistleblowingAccessEventRepository,
  type WhistleblowingHandlerContext,
} from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import type { WhistleblowingContentContext } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"

const resolveWhistleblowingHandlerService = new ResolveWhistleblowingHandlerService()
const suppressWhistleblowingSummaryService = new SuppressWhistleblowingSummaryService()

export type WhistleblowingPermission =
  | "whistleblowing:designation:read"
  | "whistleblowing:designation:write"
  | "whistleblowing:notice:write"

/** 担当者の読み書きの種類。拒否もこの種類で通報の監査に残す。 */
export type WhistleblowingHandlerAction = Parameters<WhistleblowingHandlerContext["record"]>[0]

/**
 * 通報の中身を暗号化し開く鍵。配備の `WHISTLEBLOWING_CONTENT_KEYS` から要求ごとに作る。鍵が無いか違えば、書き込みは
 * 断られ、読み取りは失敗になり、平文を返さない。
 */
function contentsOf(c: Context<HonoEnv>): WhistleblowingContentContext {
  return {
    contents: JsonSealer.fromEnv(c.env.WHISTLEBLOWING_CONTENT_KEYS, "WHISTLEBLOWING_CONTENT_KEYS"),
  }
}

/** 暗号化した中身を開けないか暗号化できないときの応答。鍵の設定の誤りか書き換えで、平文を返さない。 */
export function whistleblowingContentUnavailable(): never {
  throw new HTTPException(503, { message: "whistleblowing_content_unavailable" })
}

/**
 * 応答に載せる失敗の理由と状態。見つからない対象は404、人や担当者の不足は403、中身を暗号化できないか開けないときは503、
 * それ以外は409。
 */
export function whistleblowingFailure(result: string): never {
  if (result === "employee_directory_unavailable") throw new HTTPException(503, { message: result })
  if (result === "whistleblowing_content_unavailable") whistleblowingContentUnavailable()
  const status = result.endsWith("_not_found")
    ? 404
    : result.endsWith("_human_required") ||
        result === "whistleblowing_human_handler_required" ||
        result === "whistleblowing_designation_acknowledger_mismatch" ||
        result === "whistleblowing_exclusion_self_lift"
      ? 403
      : result === "follow_up_limited"
        ? 429
        : result === "follow_up_code_invalid"
          ? 404
          : result === "idempotency_key_required"
            ? 400
            : 409
  throw new HTTPException(status, { message: result })
}

/**
 * 通報者の要求の準備。認証を求めず、アカウント、主体、セッション、IPアドレス、要求の識別子、時刻を使わない。
 * 監査の一行は通報者の行として日と通報の識別子と記録の参照だけを持つ。合成の入口はこの要求にセッションを
 * 結び付けない（`api/http/anonymous-routes.ts`）。
 */
export function anonymousReporter(c: Context<HonoEnv>) {
  c.header("Cache-Control", "no-store")
  c.header("Referrer-Policy", "no-referrer")
  const now = c.var.now()
  const today = c.var.businessDateOf(now.toISOString())
  return { ...contentsOf(c), today, nowMs: now.getTime() }
}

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
  if (!session || !authentication || authentication.accountId !== session.accountId)
    throw new HTTPException(403, { message: "human_session_required" })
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
  if (proof instanceof Error) throw new HTTPException(503, { message: "authorization_unavailable" })
  if (proof === null) return deny()
  const authoritySnapshot = new CompanyAuthoritySnapshotGuard(c)
  const companyGuard = await authoritySnapshot.execute({
    accountIds: [session.accountId],
    employeeCodes: [],
  })
  const directory = new OpenCompanyEmployeeDirectory(c)
  const people = await directory.findForAccountIds([session.accountId])
  if (companyGuard instanceof Error || people instanceof Error)
    throw new HTTPException(503, { message: "employment_unavailable" })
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
  if (grant === "whistleblowing_handler_required" || employee === undefined) return deny()
  const employeeId = String(employee.id)
  // 通報を指す要求は、担当者がその通報から外されていれば、無い通報と同じく見つからないとし、拒否を残す。
  // 外されたことが読み書きの間に記録されたときは、同じバッチの文が読み書きを取り消す。
  const exclusions = new WhistleblowingExclusionReadAdapter(c)
  if (reportId !== null) {
    const excluded = await exclusions.isExcluded(reportId, employeeId).catch(() => null)
    if (excluded === null)
      throw new HTTPException(503, { message: "whistleblowing_exclusion_unavailable" })
    if (excluded) return deny("handler", "whistleblowing_report_not_found")
  }
  const assertions = proof.assertions(now)
  if (assertions instanceof Error)
    throw new HTTPException(403, { message: "authorization_changed" })
  return {
    db,
    ...contentsOf(c),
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

/**
 * 在籍している従業員なら誰でも読める窓口の案内（担当者の一覧と周知の記録）の主体。権限を求めず、在籍と人の本人の
 * セッションだけを確かめる。通報の中身には触れず、書き込みには使わない。
 */
export async function requireWhistleblowingEmployee(c: Context<HonoEnv>) {
  const actor = await requireActiveEmployee(c)
  return {
    ...actor,
    today: c.var.businessDateOf(actor.now.toISOString()),
    audit: (): never => {
      throw new HTTPException(403, { message: "permission_required" })
    },
  }
}

/**
 * 担当者の指定と周知の記録の主体。在籍と権限をSystemとCompanyで確かめ、指定の版と周知の記録の読み書きはSystemの
 * 監査に残す。指定の受諾は指定された本人が行い、権限を求めない（`acknowledge`）。指定と解除はSystemの申請で、
 * 案を書いた人とも代理とも異なる人の承認を確かめる。
 */
export async function requireWhistleblowingManager(
  c: Context<HonoEnv>,
  permission: WhistleblowingPermission | "acknowledge",
) {
  const actor =
    permission === "acknowledge"
      ? await requireActiveEmployee(c)
      : await c.var.requireEmployedActor(permission)
  const today = c.var.businessDateOf(actor.now.toISOString())
  const human = c.var.resolveOperationPrincipal() === "human"

  const authorize = async (number: number, author: string, submittedAt: string) => {
    return c.var.verifyApproval({
      subject: "whistleblowing",
      procedure: c.env.WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE,
      number,
      author,
      submittedAt,
      accountId: actor.accountId,
      at: actor.now,
    })
  }
  return { ...actor, today, human, authorize }
}

/**
 * 権限を求めない在籍の従業員の主体。窓口の案内を読むときと、指定された本人が自分を指す指定を受諾するときに使う。
 * 在籍と人の本人のセッションを確かめ、受諾の版はSystemの監査に残す。受諾できるのが指定された本人だけであることは
 * 指定の版が確かめる。
 */
async function requireActiveEmployee(c: Context<HonoEnv>) {
  c.header("Cache-Control", "no-store")
  const session = c.var.session
  const authentication = c.var.bearerReadAuthentication
  const now = c.var.now()
  const database = c.env.DB
  if (
    !session ||
    !authentication ||
    authentication.machineCredentialId !== null ||
    authentication.accountId !== session.accountId
  )
    throw new HTTPException(403, { message: "human_session_required" })
  const authorization = new AuthorizeSystemRead(c)
  const proof = await authorization.execute({
    authentication,
    at: now,
  })
  if (proof instanceof Error) throw new HTTPException(503, { message: "authorization_unavailable" })
  if (proof === null) throw new HTTPException(403, { message: "permission_required" })
  const authoritySnapshot = new CompanyAuthoritySnapshotGuard(c)
  const companyGuard = await authoritySnapshot.execute({
    accountIds: [session.accountId],
    employeeCodes: [],
  })
  const directory = new OpenCompanyEmployeeDirectory(c)
  const people = await directory.findForAccountIds([session.accountId])
  if (companyGuard instanceof Error || people instanceof Error)
    throw new HTTPException(503, { message: "employment_unavailable" })
  const employee = people.find((person) => person.accountId === session.accountId)?.employee
  if (employee?.id !== session.employeeId || employee.employment?.status !== "ACTIVE")
    throw new HTTPException(403, { message: "active_employment_required" })
  const assertions = proof.assertions(now)
  if (assertions instanceof Error)
    throw new HTTPException(403, { message: "authorization_changed" })
  const requestId = c.var.auditContext.requestId
  return {
    db: database,
    guards: [...assertions, companyGuard],
    accountId: session.accountId,
    employeeId: session.employeeId,
    requestId,
    now,
    disclose: async () => {},
    audit: (target: string, id: string, revision: number) => {
      const event = createAuditEvent(c.var.uuid(), {
        actorAccountId: session.accountId,
        action: `${target}.record.saved`,
        targetType: target,
        targetId: id,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: JSON.stringify({ basis: "designee_acknowledgment" }),
        beforeJson: null,
        afterJson: null,
        metadataJson: JSON.stringify({ revision, request_id: requestId }),
        occurredAt: now,
      })
      if (event instanceof Error) throw new HTTPException(503, { message: "audit_unavailable" })
      const audit = new OpenAuditWriter(c)
      return audit.prepareAppend(event)
    },
  }
}

/**
 * 運用の実績の概要の設定。件数を伏せる下限は `WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT`、年度の始まりの月は
 * Companyの法人プロフィールの今日の版から読み、定めが無ければ1月とする。下限の設定が壊れていれば集計を断る。
 */
export async function readWhistleblowingSummarySettings(c: Context<HonoEnv>, today: string) {
  const minimum = suppressWhistleblowingSummaryService.parseWhistleblowingSummaryMinimum(
    c.env.WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT,
  )
  if (minimum instanceof Error)
    throw new HTTPException(503, { message: "whistleblowing_summary_configuration_invalid" })
  const profile = await readCompanyOrganizationProfile({
    database: c.env.DB,
    organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
    effectiveOn: CalendarDateValue.restore(today),
  })
  if (profile instanceof Error)
    throw new HTTPException(503, { message: "company_profile_unavailable" })
  return { minimum, startMonth: profile?.fiscalYearStartMonth ?? 1 }
}
