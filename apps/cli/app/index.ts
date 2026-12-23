import { HTTPException } from "hono/http-exception"
import { factory } from "@/factory"
import { loadConfig } from "@/lib/config/load-config"
import { toConnectionErrorMessage } from "@/lib/http/to-connection-error-message"
import employeeHandler from "@/app/employees/route"
import employeeSearchHandler from "@/app/employees/search/route"
import loginHandler from "@/app/login/route"
import bootstrapHandler from "@/app/bootstrap/route"
import accountsHandler from "@/app/accounts/route"
import whoamiHandler from "@/app/whoami/route"
import employeeRegisterHandler from "@/app/employees/register/route"
import employeeShowHandler from "@/app/employees/show/[employee_code]/route"
import employeeUpdateHandler from "@/app/employees/update/[employee_code]/route"
import employeeTimelineHandler from "@/app/employees/timeline/route"
import employeeStateHandler from "@/app/employees/state/route"
import stepUpHandler from "@/app/step-up/route"

const base = factory.createApp()

base.onError(async (error, c) => {
  // ハンドラに到達して投げられたエラーであることを示すマーカー。
  // 未登録パスで Hono が返す素の 404 と、ハンドラ由来の 404 を index.ts で区別する。
  c.header("x-base-handler-error", "1")

  if (error instanceof HTTPException) {
    if (error.status === 401) {
      return c.text(
        `${error.message}\n認証されていません。'base login' でログインしてください。`,
        error.status,
      )
    }

    if (error.status === 403) {
      return c.text(`${error.message}\nこの操作を実行する権限がありません。`, error.status)
    }

    return c.text(error.message, error.status)
  }

  // HTTPException でない = API への接続失敗・タイムアウトなど。接続先を添えて案内する。
  const config = await loadConfig()

  const connectionMessage = toConnectionErrorMessage(error, config.base_url)

  if (connectionMessage !== null) {
    return c.text(connectionMessage, 500)
  }

  return c.text(error instanceof Error ? error.message : String(error), 500)
})

/**
 * すべて POST で登録する。位置引数は path param、`--flag value` は JSON body。
 * ファイル構造（routes/<path>/route.ts、Next.js App Router 記法）に対応する。
 */
const routes = base

routes.post("/login", ...loginHandler)
routes.post("/bootstrap", ...bootstrapHandler)
routes.post("/whoami", ...whoamiHandler)
routes.post("/step-up", ...stepUpHandler)

routes.post("/accounts", ...accountsHandler)
routes.post("/accounts/*", ...accountsHandler)

routes.post("/employees", ...employeeHandler)
routes.post("/employees/search", ...employeeSearchHandler)
routes.post("/employees/register", ...employeeRegisterHandler)
routes.post("/employees/show/:employee_code?", ...employeeShowHandler)
routes.post("/employees/update/:employee_code?", ...employeeUpdateHandler)
routes.post("/employees/timeline", ...employeeTimelineHandler)
routes.post("/employees/state", ...employeeStateHandler)

export const app = routes
