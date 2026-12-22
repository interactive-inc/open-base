import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import type { ReviewCommand } from "@open-base/core/talent/review/interface/ports/review-context"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import { z } from "zod"

export async function reviewCommand(
  c: Context<HonoEnv>,
  operation: string,
  input: { reason: string },
  id: string | null,
): Promise<ReviewCommand> {
  const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
  if (!key.success) {
    throw new HTTPException(400, { message: "a UUID Idempotency-Key is required" })
  }
  const canonical = CanonicalSystemJsonValue.create({ operation, id, input })
  if (canonical instanceof Error) {
    throw new HTTPException(422, { message: "invalid command" })
  }
  const digest = await ProposalDigestValue.create(canonical)
  if (digest instanceof Error) {
    throw new HTTPException(422, { message: "invalid command" })
  }
  return {
    idempotencyKey: key.data,
    digest: digest.toString(),
    reason: input.reason,
    operation,
    detail: input,
  }
}
