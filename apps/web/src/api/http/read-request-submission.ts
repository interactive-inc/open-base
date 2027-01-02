import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ReadSystemApprovalEvidence } from "@open-base/core/approval/workflow/interface/queries/read-system-approval-evidence"
import { requestControls } from "@/lib/request-controls"

type Props = Readonly<{
  /** 承認の要らない変更なら null。 */
  number: number | null
  procedure: string | undefined
}>

/**
 * 申請番号の申請と判断を読んで、ユースケースへ渡す値を返す。読めない失敗も、再送の判定より先に止めないように値で返す。
 * 読めたことは要求の統制に残す。承認として使えないものはユースケースが拒否するので、成功した要求では承認を確かめたことになる。
 */
export async function readRequestSubmission(c: Context<HonoEnv>, props: Props) {
  if (props.number === null || !props.procedure) {
    return null
  }

  const submission = await new ReadSystemApprovalEvidence(c).execute({ number: props.number })

  if (!(submission instanceof ApplicationError)) {
    requestControls.mark(c, "approval")
  }

  return submission
}
