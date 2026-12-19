import { SystemStepUpGrantRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-step-up-grant.repository"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"
import { zAccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { SystemPrincipalUnavailableError, SystemStepUpRequiredError } from "@/lib/system/errors"
import { systemFactory } from "@/lib/system/request-environment/system-factory"

/** 高リスク操作の直前に、現在のAccountへ束縛した短命な再認証grantを検証する。 */
export const requireSystemStepUp = systemFactory.createMiddleware<{
  // 生のヘッダーを下で検証するため、契約には必須入力だけを宣言する。
  in: { header: { "x-system-step-up": string } }
}>(async (context, next) => {
  const rawToken = context.req.header("x-system-step-up")
  if (rawToken === undefined || !/^[0-9a-f]{64}$/.test(rawToken)) {
    throw new SystemStepUpRequiredError()
  }
  const tokenHash = await new SystemPrincipalSecretService().hashRawSecret(rawToken)
  if (tokenHash instanceof Error) throw new SystemPrincipalUnavailableError(tokenHash)
  const accountId = zAccountId.safeParse(context.var.userId)
  if (!accountId.success) throw new SystemStepUpRequiredError()
  const accepted = await new SystemStepUpGrantRepository({ env: { DB: context.env.DB } }).use(
    accountId.data,
    tokenHash,
    context.var.now(),
  )
  if (accepted instanceof Error) throw new SystemPrincipalUnavailableError(accepted)
  if (!accepted) throw new SystemStepUpRequiredError()

  await next()
})
