import type { Context } from "hono"
import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { HonoEnv } from "@/bindings"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"

type ApprovalRequest = Parameters<VerifyApprovedSubmission["execute"]>[0] & {
  subject:
    | "budget"
    | "invoice"
    | "expense"
    | "journal"
    | "fixed_asset"
    | "recruitment"
    | "attendance"
    | "regulation"
    | "privacy"
    | "whistleblowing"
}
export async function verifyApproval(c: Context<HonoEnv>, input: ApprovalRequest) {
  const verifier = new VerifyApprovedSubmission(c)
  const result = await verifier.execute(input)
  if (result instanceof UnavailableError)
    throw toHttpException(
      new UnavailableError(`${input.subject}_approval_unavailable`, undefined, { cause: result }),
    )
  if (result instanceof ApplicationError)
    throw toHttpException(
      new ConflictError(
        input.subject === "recruitment"
          ? "recruitment_offer_approval_invalid"
          : `${input.subject}_approval_invalid`,
        undefined,
        { cause: result },
      ),
    )
  requestControls.mark(c, "approval")
  return result
}
