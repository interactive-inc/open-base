import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { ApplicationError } from "@open-base/core/lib/errors"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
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
  action: "listed" | "read" | "recorded" | "audit_read" | "erased",
) {
  c.header("Cache-Control", "no-store")
  const session = c.var.session
  const now = c.var.now()
  const requestId = c.var.auditContext.requestId
  if (!session) {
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
  const employee = await c.var.findActiveEmployee("designated_handler")
  if (employee instanceof ApplicationError) {
    return deny()
  }
  const designations = new HealthDesignationReadAdapter(c)
  const grant = resolveHealthHandlerService.resolveHealthHandler({
    human: c.var.resolveOperationPrincipal() === "human",
    // 機械の資格情報と、在籍しない人は、上で断っている。
    machine: false,
    activeEmployee: true,
    designations: await designations.latestFor(employee.employeeId),
  })
  if (grant instanceof ApplicationError) {
    return deny()
  }
  return {
    scopes: grant.scopes,
    /** 理由、所見の有無、意見、措置を暗号化し開く鍵。無いか違えば、読み書きは503になる。 */
    contents: JsonSealer.fromEnv(c.env.HEALTH_RECORD_KEYS, "HEALTH_RECORD_KEYS"),
    today,
    guards: [...employee.guards, designations.requireEffective(grant.designationIds)],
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
