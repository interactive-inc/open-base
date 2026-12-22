import { createContext } from "@open-base/core/lib/database/create-context"
import { SystemStepUpGrantRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-step-up-grant.repository"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemPrincipalUnavailableError, SystemStepUpRequiredError } from "@/lib/system/errors"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { requestControls } from "@/lib/http/request-controls"

type StepUpContext = Readonly<{
  req: { header(name: string): string | undefined }
  var: { userId?: unknown; now(): Date }
  env: { DB: D1Database }
}>

/**
 * 現在のAccountへ束縛した短命な再認証grantを検証し、一度だけ使う。本文の内容で再認証の要否が
 * 決まる入口は、本文を検証した後にこれを呼ぶ。同じ要求で検証済みなら、grantを再び消費しない。
 */
export async function verifySystemStepUp(context: StepUpContext) {
  if (requestControls.has(context, "step_up")) {
    return
  }
  const rawToken = context.req.header("x-system-step-up")
  if (rawToken === undefined || !/^[0-9a-f]{64}$/.test(rawToken)) {
    throw new SystemStepUpRequiredError()
  }
  const tokenHash = await new SystemPrincipalSecretService().hashRawSecret(rawToken)
  if (tokenHash instanceof Error) {
    throw new SystemPrincipalUnavailableError(tokenHash)
  }
  const accountId = zAccountId.safeParse(context.var.userId)
  if (!accountId.success) {
    throw new SystemStepUpRequiredError()
  }
  const accepted = await new SystemStepUpGrantRepository(createContext(context)).use(
    accountId.data,
    tokenHash,
    context.var.now(),
  )
  if (accepted instanceof Error) {
    throw new SystemPrincipalUnavailableError(accepted)
  }
  if (!accepted) {
    throw new SystemStepUpRequiredError()
  }
  requestControls.mark(context, "step_up")
}

/** 高リスク操作の直前に、現在のAccountへ束縛した短命な再認証grantを検証する。 */
export const requireSystemStepUp = systemFactory.createMiddleware<{
  // 生のヘッダーを下で検証するため、契約には必須入力だけを宣言する。
  in: { header: { "x-system-step-up": string } }
}>(async (context, next) => {
  await verifySystemStepUp(context)
  await next()
})
