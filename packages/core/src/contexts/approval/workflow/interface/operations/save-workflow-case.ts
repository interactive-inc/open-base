import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { ConflictError } from "@open-base/core/lib/errors"

type Props = Readonly<{
  /** 案件より先に流す文。業務の資格の確かめと、案件の状態が移る前に済ませる書き込み。 */
  before?: ReadonlyArray<D1PreparedStatement>
  /** `PrepareWorkflow*` が返した文。続けて呼んだときは、最後に返った文だけを渡す。 */
  statements: ReadonlyArray<BatchStatement>
  /** 案件の後に流す文。移った後の状態を読む業務の記録。 */
  after?: ReadonlyArray<D1PreparedStatement>
}>

/**
 * 案件の文と業務の文を、一つのバッチで保存する。読んだ後に案件が変わっていれば `workflow_case_changed`、手続きの版が
 * 替わっていれば `workflow_procedure_changed`、関わる人が今は有効でなければ `workflow_account_unavailable`、代理の委任が
 * 切れていれば `workflow_delegation_ended` を返す。ほかの理由で止まったときは、呼ぶ側が見分けられるよう元の失敗を返す。
 */
export class SaveWorkflowCase {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<true | ConflictError | Error> {
    const connection = this.c.env.DB

    try {
      await connection.batch([
        ...(props.before ?? []),
        ...props.statements.map((statement) => toD1Statement(connection, statement)),
        ...(props.after ?? []),
      ])

      return true
    } catch (cause) {
      const reason = [
        "workflow_case_changed",
        "workflow_procedure_changed",
        "workflow_account_unavailable",
        "workflow_delegation_ended",
      ].find((candidate) => isAbortedByGuard(cause, candidate))

      if (reason !== undefined) {
        return new ConflictError(reason, undefined, { cause })
      }

      return cause instanceof Error ? cause : new Error("failed to save workflow case", { cause })
    }
  }
}
