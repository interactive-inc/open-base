import { readFile as readLocalFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import { basename, extname } from "node:path"
import { ensureAuth } from "./local-client"
import { apiUrl } from "@/mcp/lib/api-url.ts"

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".heic": "image/heic",
}

/**
 * MCP host のマシン上にあるファイルを API へ預け、attachment_id を返す。
 * 本体は base64 で会話に載せず、この関数がローカルから直接読んで送る。
 */
export async function uploadAttachment(path: string): Promise<string> {
  const contentType = CONTENT_TYPES[extname(path).toLowerCase()]

  if (contentType === undefined) {
    throw new Error(`添付できるのは ${Object.keys(CONTENT_TYPES).join(", ")} です: ${path}`)
  }

  if (!existsSync(path)) {
    throw new Error(`ファイルが見つかりません: ${path}`)
  }

  const auth = await ensureAuth()

  const form = new FormData()

  form.set(
    "file",
    new File([new Uint8Array(await readLocalFile(path))], basename(path), { type: contentType }),
  )

  const headers: Record<string, string> = {}

  if (auth.token !== null) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(apiUrl("/system/attachments", auth.baseUrl), {
    method: "POST",
    headers,
    body: form,
  })

  if (!response.ok) {
    throw new Error(`添付のアップロードに失敗しました (${response.status})`)
  }

  const body: unknown = await response.json()

  if (typeof body !== "object" || body === null || !("id" in body)) {
    throw new Error("添付の応答に id がありません")
  }

  return String(body.id)
}
