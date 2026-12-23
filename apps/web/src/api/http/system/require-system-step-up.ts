import { systemFactory } from "@/api/http/system/system-factory"
import { verifySystemStepUp } from "@/api/http/system/verify-system-step-up"

/** 高リスク操作の直前に、現在のAccountへ束縛した短命な再認証grantを検証する。 */
export const requireSystemStepUp = systemFactory.createMiddleware<{
  // 生のヘッダーを下で検証するため、契約には必須入力だけを宣言する。
  in: { header: { "x-system-step-up": string } }
}>(async (context, next) => {
  await verifySystemStepUp(context)
  await next()
})
