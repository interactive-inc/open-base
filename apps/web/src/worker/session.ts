import { readSignedInSession } from "@/api/http/auth/read-signed-in-session"
import { readSignInMethod } from "@/api/http/auth/sign-in-method"
import { SystemSignedInSessionChannel } from "@open-base/core/system/identity/interface/request-environment/system-signed-in-session-channel"
import type { Environment } from "./access"
import { authentication } from "@/worker/authentication"

export async function withSession(request: Request, env: Environment, remote: boolean) {
  const headers = new Headers()
  const authorization = request.headers.get("authorization")
  if (authorization) {
    if (!authorization.startsWith("Bearer ") || authorization.split(".").length === 3) {
      return env
    }
    headers.set("authorization", authorization)
  } else {
    const cookie = request.headers.get("cookie")
    if (remote || !cookie) {
      return env
    }
    headers.set("cookie", cookie)
  }
  const state = await authentication(request, env).api.getSession({ headers })
  const session = readSignedInSession(state, readSignInMethod(env))
  if (!session || ((remote || authorization) && session.method !== "device")) {
    return env
  }
  return new SystemSignedInSessionChannel({ env }).attach(session)
}
