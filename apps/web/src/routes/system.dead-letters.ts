import { SystemDeliveryRepository } from "@open-base/core/system/delivery/infrastructure/repositories/system-delivery.repository"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/system-feature-permission"
import { authorizeSystemOperation } from "@/api/http/system/authorize-system-operation"
import { SystemDeliveryUnavailableError, SystemForbiddenError } from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"

// @authorization permission batch:view - dead letterと再実行状態を読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (
    !authorizeSystemOperation(
      context.var.permissions,
      SystemFeaturePermission.BATCH_VIEW.key,
      context.var.now(),
    )
  ) {
    throw new SystemForbiddenError()
  }
  const systemDeliveryRepository = new SystemDeliveryRepository(context)
  const deadLetters = await systemDeliveryRepository.findDeadLetters()
  if (deadLetters instanceof Error) {
    throw new SystemDeliveryUnavailableError(deadLetters)
  }
  return context.json({ dead_letters: deadLetters }, 200)
})
