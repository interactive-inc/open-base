import { z } from "zod"

export const zAppMcpGrantResponse = z.object({
  item: z.object({ grant: z.string() }).nullable(),
  error: z.string().optional(),
})

/** 副作用の完了だけを伝える応答。パスワード変更・再設定受付が使う。 */
export const zAppAuthAcknowledgement = z.object({
  item: z.object({ ok: z.literal(true) }),
})
