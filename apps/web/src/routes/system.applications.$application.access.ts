import { ResolveApplicationAccess } from "@open-base/core/system/authorization/interface/queries/resolve-application-access"
import { readBearerAuthorization } from "@/api/http/system/bearer-authorization"
import { SystemCredentialsInvalidError, SystemIAMUnavailableError } from "@/api/http/system/errors"
import { systemFactory } from "@/api/http/system/system-factory"
import { z } from "zod"

// @authorization owner - 登録済みの発行者が証明した本人と、このアプリへの全体権限だけを返す
export const GET = systemFactory.createHandlers(async (c) => {
  const authorization = readBearerAuthorization(c.req.header("Authorization"))
  const application = z.uuid().lowercase().safeParse(c.req.param("application"))
  if (authorization.kind !== "token" || !application.success) {
    throw new SystemCredentialsInvalidError()
  }
  const verifyApplication = new ResolveApplicationAccess(c)
  const access = await verifyApplication.execute({
    applicationId: application.data,
    token: authorization.token,
    env: c.env,
  })
  if (access instanceof Error) {
    throw new SystemIAMUnavailableError()
  }
  if (access === null) {
    throw new SystemCredentialsInvalidError()
  }
  c.header("Cache-Control", "no-store")
  return c.json(access, 200)
})
