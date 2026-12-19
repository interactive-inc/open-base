import { systemContextModule } from "@/lib/system/module"
import { systemRouteManifest } from "@/lib/system/route-manifest"
import type { SystemHonoEnv } from "@/lib/system/request-environment/system-factory"

/** 公開操作とHTTP経路へ製品が注入する実行環境。 */
export type SystemOperationEnvironment = Readonly<{
  Bindings: SystemHonoEnv["Bindings"]
  Variables: SystemHonoEnv["Variables"]
}>

/** composition rootが登録するSystemの経路とcapabilityを読む。 */
export function readSystemContextRegistration() {
  return { ...systemContextModule, routes: systemRouteManifest }
}
