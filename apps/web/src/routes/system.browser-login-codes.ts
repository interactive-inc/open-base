/** /system/browser-login-codes */
import { CreateSystemBrowserLoginCodeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/create-system-browser-login-code.adapter"
import {
  SystemBrowserLoginCodeUnavailableError,
  SystemInvalidSessionError,
} from "@/lib/system/errors"
import { CreateSystemBrowserLoginCode } from "@open-base/core/system/identity/application/auth/create-system-browser-login-code"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"

// @authorization owner - 認証済みSystem Account自身へだけone-time codeを発行する
export const POST = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const authentication = context.var.bearerReadAuthentication
  if (authentication === undefined) {
    throw new SystemInvalidSessionError()
  }

  const loginCodes = new CreateSystemBrowserLoginCodeAdapter(context)
  const createSystemBrowserLoginCode = new CreateSystemBrowserLoginCode(context, {
    loginCodes,
  })
  const creation = await createSystemBrowserLoginCode.execute({
    authentication,
    sessionFamilyId: context.var.systemAccessToken?.sid ?? null,
  })
  if (creation instanceof Error) {
    throw new SystemBrowserLoginCodeUnavailableError()
  }

  if (creation === null) {
    throw new SystemInvalidSessionError()
  }

  return context.json({ code: creation.code, expires_in: creation.expiresInSeconds }, 201)
})
