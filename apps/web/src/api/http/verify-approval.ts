import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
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
  if (result === "approval_unavailable")
    throw new HTTPException(503, { message: input.subject + "_approval_unavailable" })
  if (result === "approval_invalid")
    throw new HTTPException(409, {
      message:
        input.subject === "recruitment"
          ? "recruitment_offer_approval_invalid"
          : input.subject + "_approval_invalid",
    })
  requestControls.mark(c, "approval")
  return result
}
