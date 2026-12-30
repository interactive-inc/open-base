import { UsageError } from "@/lib/errors"
import { vi } from "vitest"
import { app } from "@/app/index"
import { toRequest } from "@/lib/router/router"

type CapturedApiRequest = {
  redirect: Request["redirect"]
  method: string
  path: string
  query: Record<string, string>
  headers: Record<string, string>
  body: unknown
}

/**
 * CLIの引数を実際の router で変換して同じprocessのアプリへ渡し、API へ届いた要求を記録する。
 * API は応答関数で置き換えるので、送信しなかった要求は記録に残らない。
 */
export async function runCliInProcess(
  argv: ReadonlyArray<string>,
  respond: () => Response = () => Response.json({ ok: true }),
) {
  const requests: Array<CapturedApiRequest> = []

  const interception = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(
      async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
        const request = input instanceof Request ? input : new Request(String(input), init)
        const url = new URL(request.url)
        const text = await request.text()
        const isJson = (request.headers.get("content-type") ?? "").includes("application/json")
        requests.push({
          redirect: request.redirect,
          method: request.method,
          path: url.pathname,
          query: Object.fromEntries(url.searchParams),
          headers: Object.fromEntries(request.headers),
          body: text === "" ? null : isJson ? JSON.parse(text) : text,
        })
        return respond()
      },
    )

  try {
    const cli = toRequest([...argv])
    const response = await app.request(cli.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(cli.body),
    })
    return { status: response.status, text: await response.text(), requests }
  } catch (error) {
    if (error instanceof UsageError) {
      return { status: error.status, text: error.message, requests }
    }
    throw error
  } finally {
    interception.mockRestore()
  }
}
