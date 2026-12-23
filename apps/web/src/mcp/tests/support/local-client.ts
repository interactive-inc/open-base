import { readFile, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { buildRequest } from "../../lib/build-request"
import type { ToolClient } from "../../lib/tool-client"

type EndpointTokens = {
  token: string | null
}

/** 接続先のオリジン。環境変数 BASE_API があればそれを使う。APIはこの下の `/api` にある。 */
export function resolveBaseUrl(): string {
  const fromEnv = process.env.BASE_API

  if (fromEnv !== undefined && fromEnv !== "") {
    return fromEnv
  }

  // パスキーはIPアドレスのoriginで使えないため、CLIと同じくportlessのホスト名を既定にする。
  return "https://base.localhost"
}

async function readTokens(baseUrl: string): Promise<EndpointTokens> {
  const file = configFile()

  let raw: string

  try {
    raw = await readFile(file, "utf8")
  } catch {
    return { token: null }
  }

  if (raw.trim() === "") {
    return { token: null }
  }

  let value: unknown

  try {
    value = JSON.parse(raw)
  } catch {
    return { token: null }
  }

  if (typeof value !== "object" || value === null) {
    return { token: null }
  }

  const endpoints = (value as Record<string, unknown>).endpoints

  if (typeof endpoints !== "object" || endpoints === null) {
    return { token: null }
  }

  const entry = (endpoints as Record<string, unknown>)[baseUrl]

  if (typeof entry !== "object" || entry === null) {
    return { token: null }
  }

  const e = entry as Record<string, unknown>
  const accessToken =
    typeof e.accessToken === "string" && e.accessToken !== "" ? e.accessToken : null

  return { token: accessToken }
}

function configDir(): string {
  return process.env.BASE_CONFIG_DIR ?? join(homedir(), ".config", "base")
}

function configFile(): string {
  return join(configDir(), "settings.json")
}

let cachedBaseUrl: string | null = null
let cachedToken: string | null = null

export async function ensureAuth(): Promise<{ baseUrl: string; token: string | null }> {
  if (cachedBaseUrl !== null) {
    return { baseUrl: cachedBaseUrl, token: cachedToken }
  }

  cachedBaseUrl = resolveBaseUrl()

  const tokens = await readTokens(cachedBaseUrl)

  cachedToken = tokens.token

  return { baseUrl: cachedBaseUrl, token: cachedToken }
}

export const localClient: ToolClient = {
  origin: resolveBaseUrl(),
  async send(path, options) {
    const { baseUrl, token } = await ensureAuth()

    return fetch(buildRequest(path, options, baseUrl, token))
  },
  async download(res, outputPath) {
    const body = new Uint8Array(await res.arrayBuffer())

    await writeFile(outputPath, body, { flag: "wx", mode: 0o600 })

    return {
      path: outputPath,
      bytes: body.byteLength,
      content_type: res.headers.get("content-type"),
    }
  },
}
