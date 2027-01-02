import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { ReviewCommandValue } from "@open-base/core/review/review/domain/values/review-command.value"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import { z } from "zod"

export async function reviewCommand(
  c: Context<HonoEnv>,
  operation: string,
  input: { reason: string },
  id: string | null,
): Promise<ReviewCommandValue> {
  const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
  if (!key.success) {
    throw new HTTPException(400, { message: "a UUID Idempotency-Key is required" })
  }
  const canonical = CanonicalSystemJsonValue.create({ operation, id, input })
  if (canonical instanceof Error) {
    throw new HTTPException(422, { message: "invalid command" })
  }
  const digest = await ProposalDigestValue.create(canonical)
  return new ReviewCommandValue({
    idempotencyKey: key.data,
    digest: digest.value,
    reason: input.reason,
    operation,
    detail: input,
  })
}
