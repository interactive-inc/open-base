import { factory } from "@/api/http/factory"
import { controlHandlers } from "@/api/http/risk/control-operation"

const ROUTE_METHODS = ["get", "post", "put", "patch", "delete"] as const

/**
 * 生成routeを型計算可能な単位へ分割して合成するための空のHono appを作る。
 * 登録する各 handler 列の最後を、`<METHOD> <path>` の危険度の宣言で包む（`api/http/risk`）。
 * 型は登録の関数のまま保ち、hc の型計算を変えない。
 */
export function createRouteApp() {
  const app = factory.createApp()
  for (const method of ROUTE_METHODS) {
    const register = app[method].bind(app) as (path: string, ...handlers: unknown[]) => unknown
    Object.assign(app, {
      [method]: (path: string, ...handlers: unknown[]) =>
        register(path, ...controlHandlers(`${method.toUpperCase()} ${path}`, handlers)),
    })
  }
  return app
}
