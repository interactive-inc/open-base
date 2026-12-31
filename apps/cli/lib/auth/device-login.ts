import { setTimeout as delay } from "node:timers/promises"
import { z } from "zod"
import { readErrorBody } from "web/read-error-body"
import { ApiError } from "@/lib/errors"
import { apiUrl } from "@/lib/http/api-url"

/** CLIがBetter Authのデバイス認証で名乗るclient ID。サーバーと同じ値にする。 */
const BASE_CLI_CLIENT_ID = "base-cli"

const DEVICE_CODE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"

const zDeviceCode = z.object({
  device_code: z.string().min(1),
  user_code: z.string().min(1),
  verification_uri: z.string().min(1),
  verification_uri_complete: z.string().min(1).optional(),
  expires_in: z.number().positive(),
  interval: z.number().positive().optional(),
})

type DeviceAuthorization = Readonly<{
  deviceCode: string
  userCode: string
  /** ブラウザで開くURL。コードを含む。 */
  verificationUrl: string
  expiresAt: number
  intervalMilliseconds: number
}>

/** デバイス認証を始める。返したURLをブラウザで開き、サインインし直して承認してもらう。 */
export async function startDeviceLogin(baseUrl: string): Promise<DeviceAuthorization> {
  const response = await fetch(apiUrl("/auth/device/code", baseUrl), {
    redirect: "error",
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: BASE_CLI_CLIENT_ID }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    throw await ApiError.fromResponse(response)
  }
  const code = zDeviceCode.parse(await response.json())
  const verificationUrl = new URL(code.verification_uri_complete ?? code.verification_uri, baseUrl)
  if (code.verification_uri_complete === undefined) {
    verificationUrl.searchParams.set("user_code", code.user_code)
  }
  return Object.freeze({
    deviceCode: code.device_code,
    userCode: code.user_code,
    verificationUrl: verificationUrl.toString(),
    expiresAt: Date.now() + code.expires_in * 1_000,
    intervalMilliseconds: (code.interval ?? 5) * 1_000,
  })
}

/**
 * 承認されるまでtokenの交換を繰り返す。承認されればセッションtokenを返す。
 * 拒否や期限切れは ApiError にする。待ち時間はサーバーが指定した間隔に従う。
 */
export async function waitForDeviceLogin(
  baseUrl: string,
  authorization: DeviceAuthorization,
  sleep: (milliseconds: number) => Promise<void> = (milliseconds) => delay(milliseconds),
): Promise<string> {
  let interval = authorization.intervalMilliseconds
  while (Date.now() < authorization.expiresAt) {
    await sleep(Math.min(interval, authorization.expiresAt - Date.now()))
    if (Date.now() >= authorization.expiresAt) {
      break
    }
    const response = await fetch(apiUrl("/auth/device/token", baseUrl), {
      redirect: "error",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        grant_type: DEVICE_CODE_GRANT,
        device_code: authorization.deviceCode,
        client_id: BASE_CLI_CLIENT_ID,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (response.ok) {
      const body: unknown = await response.json().catch(() => ({}))
      // 空白や制御文字を含む値を保存すると、次の要求で本人確認ができなくなる。
      const token = z.object({ access_token: z.string().regex(/^[\x21-\x7e]+$/) }).safeParse(body)
      if (!token.success) {
        throw new ApiError(response.status, "ログインの応答に有効なセッションがありません")
      }
      return token.data.access_token
    }
    const raw = await readErrorBody(response)
    if (raw === null) {
      throw ApiError.unreadable(response.status)
    }
    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      // 読み取れた空の本文と JSON でない本文の診断は従来どおりにする。
      body = {}
    }
    const error = z.object({ error: z.string() }).safeParse(body)
    const code = error.success ? error.data.error : ""
    if (code === "authorization_pending") {
      continue
    }
    if (code === "slow_down") {
      interval += 5_000
      continue
    }
    if (code === "access_denied") {
      throw new ApiError(response.status, "ログインは拒否されました")
    }
    if (code === "expired_token") {
      break
    }
    throw new ApiError(response.status, `ERR ${response.status} ${JSON.stringify(body)}`)
  }
  throw new ApiError(400, "ログインの期限が切れました。もう一度 base login を実行してください")
}
