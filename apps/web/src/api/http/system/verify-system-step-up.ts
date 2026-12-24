import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { SystemStepUpGrantRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-step-up-grant.repository"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import {
  SystemPrincipalUnavailableError,
  SystemStepUpRequiredError,
} from "@/api/http/system/errors"
import { requestControls } from "@/lib/request-controls"

type StepUpContext = SystemD1Context &
  Readonly<{
    req: { header(name: string): string | undefined }
    var: { userId?: AccountIdValue["value"]; now(): Date }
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
  const token = rawToken === undefined ? null : new SystemSecretValue({ value: rawToken })
  if (token === null || !token.isWellFormed) {
    throw new SystemStepUpRequiredError()
  }
  const tokenHash = await token.hash()
  if (tokenHash instanceof Error) {
    throw new SystemPrincipalUnavailableError(tokenHash)
  }
  if (context.var.userId === undefined) {
    throw new SystemStepUpRequiredError()
  }
  const accepted = await new SystemStepUpGrantRepository(createContext(context)).use(
    context.var.userId,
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
