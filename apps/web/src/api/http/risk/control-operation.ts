import { httpFailureStatus } from "@/lib/http-failure-status"
import { AgentWriteScopesValue } from "@open-base/core/system/authorization/domain/values/agent-write-scopes.value"
import type { Context, Next } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { routeOperations } from "@/api/route-operations"
import type { OperationRiskEntry } from "@/api/http/risk/operation-risk-entry"
import { operationRiskCatalog } from "@/api/http/risk/operation-risk.catalog"
import { rerunAfterConflict } from "@/api/http/middlewares/rerun-after-conflict"
import { resolveOperationRisk } from "@/api/http/risk/resolve-operation-risk"
import { requestControls } from "@/lib/request-controls"
import { verifySystemStepUp } from "@/api/http/system/verify-system-step-up"
import type { SystemOperationControlRecord } from "@open-base/core/system/audit/domain/values/operation-control.value"
import { AppendSystemOperationControl } from "@open-base/core/system/audit/interface/operations/append-system-operation-control"

type Handler = (c: Context<HonoEnv>, next: Next) => unknown

const catalog: Readonly<Record<string, OperationRiskEntry | undefined>> = operationRiskCatalog
const authorizations: Readonly<Record<string, string | undefined>> = routeOperations

function entryOf(operation: string) {
  const declared = authorizations[operation]
  return declared === "public" ? "public" : declared === "machine" ? "machine" : "session"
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
  const principal: SystemOperationControlRecord["principalKind"] = c.var.resolveOperationPrincipal()
  const entry = catalog[operation]
  const params = c.req.param() as Readonly<Record<string, string>>
  const base = {
    requestId: c.get("auditContext")?.requestId ?? crypto.randomUUID(),
    operation,
    principalKind: principal,
    actorAccountId: principal === "anonymous" ? null : String(c.get("userId")),
    // 閲覧と本人専用の対象は専用の監査にだけ残す。
    target: !entry || method === "GET" || entry.read || entry.humanOnly ? {} : params,
  }
  const now = () => c.get("now")?.() ?? new Date()
  let delegation: { expiresAt: string; grantFingerprint: string } | null = null
  const authority = () => {
    const permissions = c.get("permissions")
    if (c.env.RECORD_OPERATION_AUTHORITY !== "true" || !permissions || principal === "anonymous") {
      return null
    }
    return JSON.stringify({
      version: 1,
      permissions: [...permissions],
      scoped: Array.from(c.get("scopedPermissions") ?? [], (entry) => [entry[0], [...entry[1]]]),
      delegation,
    })
  }
  const append = (record: Omit<SystemOperationControlRecord, keyof typeof base | "recordedAt">) =>
    new AppendSystemOperationControl(c).execute({
      record: {
        ...base,
        ...record,
        recordedAt: now(),
        authorityJson:
          record.phase === "authorized" || record.phase === "denied" ? authority() : null,
      },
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
  const plan = declaration.plan({
    principal,
    entry: entryOf(operation),
    recordReadsFrom: c.env.OPERATION_READ_AUDIT_FROM,
  })
  const facts = { feature: entry.feature, level: declaration.level }
  if (plan.kind === "denied") {
    await deny({ ...facts, stepUp: "not_required", reasonCode: plan.reason })
    throw new HTTPException(403, { message: plan.reason })
  }
  const scopes =
    principal === "autonomous_agent"
      ? c.env.AUTONOMOUS_WRITE_SCOPES
      : principal === "delegated_agent"
        ? c.env.DELEGATED_WRITE_SCOPES
        : undefined
  const scopedAgent = declaration.write && scopes !== undefined
  let validUntil: number | undefined
  if (scopedAgent) {
    const credentialId =
      c.get("bearerReadAuthentication")?.machineCredentialId ??
      c.get("systemAccessToken")?.machineCredentialId ??
      null
    const grant = new AgentWriteScopesValue({ json: scopes }).match({
      credentialId,
      delegation:
        principal === "delegated_agent"
          ? {
              accountId: String(c.get("userId")),
              sessionFamilyId: c.get("bearerReadAuthentication")?.sessionFamilyId ?? null,
            }
          : undefined,
      operation,
      params,
      body: c.req.valid("json" as never),
      now: now(),
    })
    if (!grant) {
      await deny({ ...facts, stepUp: "not_required", reasonCode: "agent_scope_required" })
      throw new HTTPException(403, { message: "agent_scope_required" })
    }
    validUntil = Date.parse(grant.expires_at)
    if (c.env.RECORD_OPERATION_AUTHORITY === "true") {
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(grant)),
      )
      delegation = {
        expiresAt: grant.expires_at,
        grantFingerprint: Array.from(new Uint8Array(bytes), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join(""),
      }
    }
    // 再認証や業務処理を始める前にも有効期限を確かめる。
    if (now().getTime() >= validUntil) {
      await deny({ ...facts, stepUp: "not_required", reasonCode: "agent_scope_required" })
      throw new HTTPException(403, { message: "agent_scope_required" })
    }
  }
  if (plan.stepUp) {
    try {
      await verifySystemStepUp(c)
    } catch (error) {
      await deny({ ...facts, stepUp: "missing", reasonCode: "step_up_required" })
      throw error
    }
  }
  if (!plan.record && !scopedAgent) {
    return await rerunAfterConflict(c, run)
  }

  const controls = {
    ...facts,
    stepUp: plan.stepUp ? ("verified" as const) : ("not_required" as const),
    reasonCode: null,
    reasonPresence: declaration.changeReasonPresence(c.req.valid("json" as never)),
  }
  if (
    declaration.write &&
    declaration.level === "critical" &&
    !declaration.selfAuthenticating &&
    (c.env.OPERATION_INTENT_ARCHIVE !== undefined ||
      (c.env.REQUIRE_OPERATION_INTENT !== undefined && c.env.REQUIRE_OPERATION_INTENT !== "false"))
  ) {
    const archive = c.env.OPERATION_INTENT_ARCHIVE
    let saved = false
    if (
      archive &&
      (c.env.REQUIRE_OPERATION_INTENT === undefined ||
        c.env.REQUIRE_OPERATION_INTENT === "true" ||
        c.env.REQUIRE_OPERATION_INTENT === "false")
    ) {
      try {
        const key = `operation-intents/${base.requestId}.json`
        const receipt = await archive.put(
          key,
          JSON.stringify({ ...base, ...facts, recordedAt: now().toISOString() }),
          {
            onlyIf: { etagDoesNotMatch: "*" },
            httpMetadata: { contentType: "application/json" },
          },
        )
        saved = receipt?.key === key
      } catch {
        // 外部の応答をログやエラー本文に残さない。
      }
    }
    if (!saved) {
      await deny({ ...facts, stepUp: controls.stepUp, reasonCode: "intent_unavailable" })
      throw new HTTPException(503, { message: "intent_unavailable" })
    }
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
    response = await rerunAfterConflict(c, () => {
      // 事前保管の待ち時間と競合後の再試行の間にも期限を越え得る。
      if (validUntil !== undefined && !(now().getTime() < validUntil)) {
        throw new HTTPException(403, { message: "agent_scope_required" })
      }
      return run()
    })
  } catch (error) {
    await finish(httpFailureStatus(error))
    throw error
  }
  await finish(response instanceof Response ? response.status : c.res.status)
  return response
}

/**
 * route の handler 列の最後（業務の処理）を、危険度の統制と、断られた書き込みの実行し直しで包む。認証と本文の検証は先の middleware が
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
