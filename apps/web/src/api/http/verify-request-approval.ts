import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { ApplicationError } from "@open-base/core/lib/errors"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"

type Props = Parameters<VerifyApprovedSubmission["execute"]>[0]

/** 承認を照合し、通ったことをこの要求の統制の記録に残す。 */
export class VerifyRequestApproval extends VerifyApprovedSubmission {
  constructor(c: Context<HonoEnv>) {
    super(c)
  }

  override async execute(props: Props) {
    const result = await super.execute(props)

    if (!(result instanceof ApplicationError)) {
      requestControls.mark(this.c, "approval")
    }

    return result
  }
}
