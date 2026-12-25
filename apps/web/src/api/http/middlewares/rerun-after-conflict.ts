import type { Context } from "hono"
import { ApplicationError } from "@open-base/core/lib/errors"
import { HTTPException } from "hono/http-exception"
import { toHttpException } from "@/lib/to-http-exception"

function statusOf(error: unknown) {
  if (error instanceof ApplicationError) {
    return toHttpException(error).status
  }

  return error instanceof HTTPException ? error.status : 500
}

/**
 * 断られた書き込みを、一度だけ実行し直す。
 *
 * 同じ要求が同時に二つ届くと、後の要求は再送と判定されないまま、先の要求が保存した結果を見て断られる。断られた時には
 * 先の要求が確定しているので、実行し直せば再送と判定され、保存済みの結果が返る。
 *
 * 409は、何も保存していないか、リードの取引開始のように、できた記録を使って続きから進むので、どの書き込みも実行し直せる。
 * 先の要求が保存する途中を読むと422や5xxになることがあり、二重に保存しないと決まっている、冪等キーを持つ書き込みだけを
 * 実行し直す。403と404は、断ったことを監査や回数の制限に数える入口があるので、実行し直さない。実行の中で流しながら読んだ
 * 本体は、二度目には残っていないので、実行し直さない。
 */
export async function rerunAfterConflict(c: Context, run: () => unknown) {
  const keyed = c.req.header("idempotency-key") !== undefined
  const wasRead = c.req.raw.bodyUsed
  const isRerun = (status: number) =>
    c.req.raw.bodyUsed === wasRead &&
    (status === 409 || (keyed && (status === 422 || status >= 500)))

  if (c.req.method === "GET") {
    return await run()
  }

  try {
    const response = await run()

    if (!(response instanceof Response && isRerun(response.status))) {
      return response
    }
  } catch (error) {
    if (!isRerun(statusOf(error))) {
      throw error
    }
  }

  return await run()
}
