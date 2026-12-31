import { z } from "zod"
import { existsSync, openAsBlob } from "node:fs"
import { basename, extname } from "node:path"
import { ensureAuth } from "./local-client"
import { apiUrl } from "@/mcp/lib/api-url.ts"

/** 記録に残す種類の手がかり。載っていない拡張子は、種類を申告せずに預ける。 */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".heic": "image/heic",
}

/**
 * MCP host のマシン上にあるファイルを API へ預け、attachment_id を返す。
 * 本体は base64 で会話に載せず、この関数がローカルから直接、全部をメモリに載せずに送る。
 */
export async function uploadAttachment(path: string): Promise<string> {
  if (!existsSync(path)) {
    throw new Error(`ファイルが見つかりません: ${path}`)
  }

  const auth = await ensureAuth()

  const headers: Record<string, string> = {}

  if (auth.token !== null) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const url = apiUrl("/system/attachments", auth.baseUrl)

  url.searchParams.set("file_name", basename(path))

  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    headers,
    body: await openAsBlob(path, { type: CONTENT_TYPES[extname(path).toLowerCase()] ?? "" }),
  })

  if (!response.ok) {
    throw new Error(`添付のアップロードに失敗しました (${response.status})`)
  }

  const body: unknown = await response.json().catch(() => null)

  const parsed = z.object({ id: z.uuid().lowercase() }).safeParse(body)
  if (!parsed.success) {
    throw new Error("添付の応答に有効な ID がありません")
  }

  return parsed.data.id
}
