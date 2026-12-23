import type { Context, Next } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { routeOperations } from "@/api/route-operations"
import {
  operationRiskCatalog,
  type OperationRiskEntry,
} from "@/api/http/risk/operation-risk.catalog"
import { resolveOperationRisk } from "@/api/http/risk/resolve-operation-risk"
import { requestControls } from "@/lib/request-controls"
import { verifySystemStepUp } from "@/api/http/system/require-system-step-up"
import type { OperationEntry } from "@open-base/core/system/authorization/lib/operation-risk"
import { OperationRiskService } from "@open-base/core/system/authorization/domain/services/operation-risk.service"
import type { SystemOperationControlRecord } from "@open-base/core/system/audit/domain/values/operation-control.value"
import { AppendSystemOperationControl } from "@open-base/core/system/audit/interface/operations/append-system-operation-control"

const operationRiskService = new OperationRiskService()

type Handler = (c: Context<HonoEnv>, next: Next) => unknown

const catalog: Readonly<Record<string, OperationRiskEntry | undefined>> = operationRiskCatalog
const authorizations: Readonly<Record<string, string | undefined>> = routeOperations

function entryOf(operation: string): OperationEntry {
  const declared = authorizations[operation]
  return declared === "public" ? "public" : declared === "machine" ? "machine" : "session"
}

function statusOf(error: unknown) {
  return error instanceof HTTPException ? error.status : 500
}

/**
 * 宣言から導いた危険度の統制を、業務の handler の直前で強制する。
 *
 * 1. 宣言の無い操作、評価できない操作は拒否する。
 * 2. 検証済みの本文で段階を決め、主体の種類で許否を決める。拒否は記録して返す。
 * 3. 再認証が要れば、同じ要求で未消費のときだけ短命のgrantを消費する。
 * 4. 高以上の書き込みは、実行の前に段階と満たした統制を記録し、記録できなければ実行しない。
 *    実行の後に結果と、業務が承認を確かめたかを記録する。
 */
async function controlOperation(operation: string, c: Context<HonoEnv>, run: () => unknown) {
  const method = operation.slice(0, operation.indexOf(" "))
  const principal = c.var.resolveOperationPrincipal()
  const base = {
    requestId: c.get("auditContext")?.requestId ?? crypto.randomUUID(),
    operation,
    principalKind: principal,
    actorAccountId: principal === "anonymous" ? null : String(c.get("userId")),
    target: c.req.param() as Readonly<Record<string, string>>,
  }
  const now = () => c.get("now")?.() ?? new Date()
  const append = (record: Omit<SystemOperationControlRecord, keyof typeof base | "recordedAt">) =>
    new AppendSystemOperationControl(c).execute({
      record: { ...base, ...record, recordedAt: now() },
    })
  const deny = async (
    record: Pick<SystemOperationControlRecord, "feature" | "level" | "stepUp" | "reasonCode">,
  ) => {
    const failure = await append({
      ...record,
      phase: "denied",
      approval: "not_required",
      status: null,
    })
    if (failure) {
      console.error(JSON.stringify({ event: "operation_control_unrecorded", operation }))
    }
  }

  const entry = catalog[operation]
  if (entry === undefined || authorizations[operation] === undefined) {
    await deny({
      feature: null,
      level: "critical",
      stepUp: "not_required",
      reasonCode: "undeclared",
    })
    throw new HTTPException(403, { message: "operation_undeclared" })
  }
  const declaration = resolveOperationRisk(entry, method, c.req.valid("json" as never))
  const plan = operationRiskService.plan(declaration, principal, entryOf(operation))
  const facts = { feature: entry.feature, level: declaration.level }
  if (plan.kind === "denied") {
    await deny({ ...facts, stepUp: "not_required", reasonCode: plan.reason })
    throw new HTTPException(403, { message: plan.reason })
  }
  if (plan.stepUp) {
    try {
      await verifySystemStepUp(c)
    } catch (error) {
      await deny({ ...facts, stepUp: "missing", reasonCode: "step_up_required" })
      throw error
    }
  }
  if (!plan.record) {
    return await run()
  }

  const controls = {
    ...facts,
    stepUp: plan.stepUp ? ("verified" as const) : ("not_required" as const),
    reasonCode: null,
  }
  const authorized = await append({
    ...controls,
    phase: "authorized",
    approval: plan.approval ? "required" : "not_required",
    status: null,
  })
  if (authorized) {
    throw new HTTPException(503, { message: "operation_control_unavailable" })
  }

  // 申請を読めても、使えるかはユースケースが決める。拒否した要求では承認を確かめたと記録しない。
  const finish = async (status: number) => {
    const failure = await append({
      ...controls,
      phase: status < 400 ? "completed" : "failed",
      approval: !plan.approval
        ? "not_required"
        : status < 400 && requestControls.has(c, "approval")
          ? "verified"
          : "not_verified",
      status,
    })
    if (failure) {
      console.error(JSON.stringify({ event: "operation_outcome_unrecorded", operation }))
    }
  }
  let response: unknown
  try {
    response = await run()
  } catch (error) {
    await finish(statusOf(error))
    throw error
  }
  await finish(response instanceof Response ? response.status : c.res.status)
  return response
}

/**
 * route の handler 列の最後（業務の処理）を、危険度の統制で包む。認証と本文の検証は先の middleware が
 * 済ませているため、統制は認証済みの主体と検証済みの本文で判定できる。型は元の handler 列のまま返す。
 */
export function controlHandlers<const H extends readonly unknown[]>(
  operation: string,
  handlers: H,
): H {
  const last = handlers.at(-1) as Handler | undefined
  if (typeof last !== "function") {
    return handlers
  }
  const controlled: Handler = (c, next) => controlOperation(operation, c, () => last(c, next))
  return [...handlers.slice(0, -1), controlled] as unknown as H
}
