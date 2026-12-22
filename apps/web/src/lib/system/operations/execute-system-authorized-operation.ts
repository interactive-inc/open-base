import { createContext } from "@open-base/core/lib/database/execution-context"
import { SystemD1AuthorizedExecutionAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-authorized-execution.adapter"

/** 承認済みCaseの一回限りの実行許可を消費し、呼び出し側の変更と同じD1 batchで確定する。 */
export function executeSystemAuthorizedOperation(
  context: ConstructorParameters<typeof SystemD1AuthorizedExecutionAdapter>[0],
  ...input: Parameters<SystemD1AuthorizedExecutionAdapter["execute"]>
): ReturnType<SystemD1AuthorizedExecutionAdapter["execute"]> {
  return new SystemD1AuthorizedExecutionAdapter(createContext(context)).execute(...input)
}
