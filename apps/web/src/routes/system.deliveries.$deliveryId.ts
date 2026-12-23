import { type AccountId, zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemDeliveryRepository } from "@open-base/core/system/delivery/infrastructure/repositories/system-delivery.repository"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-principal.repository"
import { authorizeSystemOperation } from "@/api/http/system/authorize-system-operation"
import {
  SystemDeliveryConflictError,
  SystemDeliveryNotFoundError,
  SystemDeliveryUnavailableError,
  SystemForbiddenError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { ClaimSystemDelivery } from "@open-base/core/system/delivery/application/claim-system-delivery"
import { HeartbeatSystemDelivery } from "@open-base/core/system/delivery/application/heartbeat-system-delivery"
import { SucceedSystemDelivery } from "@open-base/core/system/delivery/application/succeed-system-delivery"
import { FailSystemDelivery } from "@open-base/core/system/delivery/application/fail-system-delivery"
import { RecoverSystemDelivery } from "@open-base/core/system/delivery/application/recover-system-delivery"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { systemFactory } from "@/api/http/system/system-factory"
import { systemDeliveryResponse } from "@/api/http/system/system-delivery-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const body = z.discriminatedUnion("action", [
  z
    .object({
      kind: z.enum(["job", "outbox"]),
      action: z.literal("claim"),
      lease_seconds: z.number().int().min(1).max(3_600),
    })
    .strict(),
  z
    .object({
      kind: z.enum(["job", "outbox"]),
      action: z.literal("heartbeat"),
      lease_token: z.string().regex(/^[0-9a-f]{64}$/),
      lease_seconds: z.number().int().min(1).max(3_600),
    })
    .strict(),
  z
    .object({
      kind: z.enum(["job", "outbox"]),
      action: z.literal("succeed"),
      lease_token: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .strict(),
  z
    .object({
      kind: z.enum(["job", "outbox"]),
      action: z.literal("fail"),
      lease_token: z.string().regex(/^[0-9a-f]{64}$/),
      error_code: z.string().regex(/^[a-z][a-z0-9_.:-]{0,199}$/),
      retry_at: z.iso.datetime({ offset: true }),
    })
    .strict(),
  z.object({ kind: z.enum(["job", "outbox"]), action: z.literal("recover") }).strict(),
])

// @authorization permission batch:execute - 機械Principalのlease tokenでjob・outboxを単調遷移する
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ deliveryId: z.string().regex(/^\S{1,255}$/) }).strict()),
  zValidator("json", body),
  async (context) => {
    const input = context.req.valid("json")
    const now = context.var.now()
    const permission = input.kind === "job" ? "batch:execute" : "integration:write"
    if (!authorizeSystemOperation(context.var.permissions, permission, now)) {
      throw new SystemForbiddenError()
    }
    if (input.action === "recover" && !context.var.permissions.has("system:admin")) {
      throw new SystemForbiddenError()
    }
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemDeliveryUnavailableError(accountId.error)
    }
    if (input.action === "claim") {
      const systemPrincipalRepository = new SystemPrincipalRepository(context)
      const principal = await systemPrincipalRepository.find({
        accountId: accountId.data,
      })
      if (principal instanceof Error) {
        throw new SystemDeliveryUnavailableError(principal)
      }
      if (principal === null || principal.kind === "human") {
        throw new SystemForbiddenError()
      }
    }
    const result = await changeDelivery(context, {
      id: context.req.valid("param").deliveryId,
      body: input,
      accountId: accountId.data,
      now,
    })
    if (result instanceof NotFoundError) {
      throw new SystemDeliveryNotFoundError()
    }
    if (result instanceof ForbiddenError) {
      throw new SystemForbiddenError()
    }
    if (result instanceof ConflictError) {
      throw new SystemDeliveryConflictError()
    }
    if (result instanceof Error) {
      throw new SystemDeliveryUnavailableError(result)
    }

    return context.json(
      {
        delivery: systemDeliveryResponse(result.delivery),
        ...(result.leaseToken === null ? {} : { lease_token: result.leaseToken }),
      },
      200,
    )
  },
)

async function changeDelivery(
  context: Context,
  props: Readonly<{ id: string; body: z.output<typeof body>; accountId: AccountId; now: Date }>,
) {
  const deliveryRepository = new SystemDeliveryRepository(context)
  const deps = { deliveryRepository, auditWriter: new SystemAuditWriter(context) }
  const target = {
    kind: props.body.kind,
    id: props.id,
    accountId: props.accountId,
    now: props.now,
  }
  switch (props.body.action) {
    case "claim": {
      const claim = new ClaimSystemDelivery(context, deps)
      return claim.execute({
        ...target,
        leaseMilliseconds: props.body.lease_seconds * 1_000,
      })
    }
    case "heartbeat": {
      const heartbeat = new HeartbeatSystemDelivery(context, deps)
      return heartbeat.execute({
        ...target,
        leaseToken: props.body.lease_token,
        leaseMilliseconds: props.body.lease_seconds * 1_000,
      })
    }
    case "succeed": {
      const succeed = new SucceedSystemDelivery(context, deps)
      return succeed.execute({ ...target, leaseToken: props.body.lease_token })
    }
    case "fail": {
      const fail = new FailSystemDelivery(context, deps)
      return fail.execute({
        ...target,
        leaseToken: props.body.lease_token,
        errorCode: props.body.error_code,
        retryAt: new Date(props.body.retry_at),
      })
    }
    case "recover": {
      const recover = new RecoverSystemDelivery(context, deps)
      return recover.execute(target)
    }
  }
}
