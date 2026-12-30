import type { app } from "web/app"
import { hc } from "hono/client"
import { resolveBaseUrl } from "@/lib/config/resolve-base-url"
import { SettingsFile } from "@/lib/config/settings-file"
import { ApiError } from "@/lib/errors"
import { apiBaseUrl } from "@/lib/http/api-url"

/**
 * 失敗した応答を ApiError にする fetch ラッパーを作る。
 * セッションの延長はサーバーが行うので、401 では再試行せずログインし直してもらう。
 */
function toFetchOrThrow(): typeof fetch {
  const handleFetch = async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    const response = await fetch(input, {
      ...init,
      redirect: "error",
      signal: init?.signal ?? AbortSignal.timeout(15_000),
    })

    if (response.ok) {
      return response
    }

    // 呼び出した側が中断したときだけ、受け取った状態より中断を優先する。
    throw await ApiError.fromResponse(response, init?.signal)
  }

  return handleFetch
}

export async function createClient(baseUrlOverride?: string | null) {
  const baseUrl = resolveBaseUrl(baseUrlOverride)

  const tokens = await new SettingsFile().tokensFor(baseUrl)

  const headers: Record<string, string> = {}

  if (tokens.token !== null) {
    headers.Authorization = `Bearer ${tokens.token}`
  }

  return hc<typeof app>(apiBaseUrl(baseUrl), { headers, fetch: toFetchOrThrow() })
}
