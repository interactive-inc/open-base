import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"

type Actor = Readonly<{ permissionKeys: ReadonlySet<string> }>

type Feature = Readonly<{ key: Parameters<typeof isFeatureReadable>[2]; message: string }>

/** 参照先の業務が無効か、読む権限が無ければ、参照先の有無を答えずに断る。 */
export function requireReadableFeature(c: Context<HonoEnv>, actor: Actor, feature: Feature): void {
  if (!isFeatureReadable(c, actor, feature.key)) {
    throw new HTTPException(403, { message: feature.message })
  }
}
