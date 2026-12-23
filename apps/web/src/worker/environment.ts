import type { Bindings } from "@/bindings"

/** Workerの入口が読む設定。業務のAPIに渡す `Bindings` に、接続方式とサインインの設定を足す。 */
export type Environment = Bindings & {
  ACCESS_MODE?: string
  ACCESS_ISSUER?: string
  ACCESS_AUDIENCE?: string
  CONNECTOR_METADATA_URL?: string
  CONNECTION_PROFILE?: string
  BETTER_AUTH_SECRET?: string
}
