import worker from "@/index"
import type { Environment } from "@/worker/environment"

/**
 * 製品のWorkerを、そのまま動かす入口。手元で届く宛先は127.0.0.1と空いている番号になるので、決めた公開の宛先に直して渡す。
 */
export default {
  fetch(request: Request, env: Environment, context: ExecutionContext) {
    const url = new URL(request.url)

    return worker.fetch(
      new Request(env.API_ORIGIN + url.pathname + url.search, request) as Parameters<
        typeof worker.fetch
      >[0],
      env,
      context,
    )
  },
}
