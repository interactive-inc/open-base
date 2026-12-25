import { observeTools } from "./observe-tools"
import { requestChannel } from "@/lib/request-channel"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { decodeJwt } from "jose"
import { createToolServer } from "@/mcp/server"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { buildRequest } from "@/mcp/lib/build-request"
import { clients } from "@/mcp/lib/tool-clients"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ResolveBearerPrincipal } from "@open-base/core/system/authorization/interface/queries/resolve-bearer-principal"
import { SystemSignedInSessionChannel } from "@/api/http/auth/system-signed-in-session-channel"
import type { Environment } from "./environment"
import { withSession } from "./session"

export async function remote(
  request: Request,
  environment: Environment,
  connector: boolean,
  dispatch: (req: Request, env: Environment) => Promise<Response>,
  tracing?: Tracing,
) {
  const origin = new URL(request.url).origin
  const resource = origin + "/connector"
  const metadata = environment.CONNECTOR_METADATA_URL
  if (
    connector &&
    (!metadata ||
      !/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9._~/-]+$/.test(metadata) ||
      new URL(metadata).origin === origin ||
      [
        environment.IDENTITY_ACCESS_TOKEN_AUDIENCE,
        environment.SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE,
        environment.IDENTITY_AUDIENCE,
      ].includes(resource))
  ) {
    return new Response(null, { status: 503 })
  }
  const challenge = () =>
    new Response(null, {
      status: 401,
      headers: {
        "WWW-Authenticate": connector ? `Bearer resource_metadata="${metadata}"` : "Bearer",
      },
    })
  const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1]
  if (!token) {
    return challenge()
  }
  if (connector) {
    // 署名とIdentityの検証は下のSystem操作で行う。複数の宛先を持つ資格はここで除外する。
    try {
      if (decodeJwt(token).aud !== resource) {
        return challenge()
      }
    } catch {
      return challenge()
    }
  }
  const env = connector
    ? { ...environment, IDENTITY_ACCESS_TOKEN_AUDIENCE: resource }
    : await withSession(request, environment, true)
  const signedInSession = new SystemSignedInSessionChannel({ env }).read()
  const now = new Date()
  const principal = await new ResolveBearerPrincipal(createContext({ env })).execute({
    env,
    credential: signedInSession ? { signedInSession } : { token },
    now,
  })
  if (principal.kind === "unavailable") {
    return new Response(null, { status: 503 })
  }
  if (
    principal.kind !== "authorized" ||
    (connector && !principal.readAuthentication.identityBindingId)
  ) {
    return challenge()
  }
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } })
  }
  return clients.run(
    {
      origin,
      async send(path, options) {
        const internal = buildRequest(path, options, origin, token)
        const ray = request.headers.get("cf-ray")
        if (ray) {
          internal.headers.set("cf-ray", ray)
        }
        const ip = request.headers.get("cf-connecting-ip")
        if (ip) {
          internal.headers.set("cf-connecting-ip", ip)
        }
        return requestChannel.run(connector ? "connector" : "mcp", () => dispatch(internal, env))
      },
    },
    async () => {
      const server = createToolServer({
        disabledFeatures: new Set(
          resolveDisabledFeatureKeys({
            enabledOptInApps: env.ENABLED_OPT_IN_APPS,
            disabledDefaultApps: env.DISABLED_DEFAULT_APPS,
          }),
        ),
        instrument:
          env.OPERATION_LOGS === "1"
            ? (target) =>
                observeTools(
                  target,
                  connector ? "connector" : "mcp",
                  request.headers.get("cf-ray") ?? undefined,
                  tracing,
                  env.OPERATION_METRICS,
                )
            : undefined,
      })
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      })
      try {
        await server.connect(transport)
        return await transport.handleRequest(request)
      } finally {
        await server.close()
      }
    },
  )
}
