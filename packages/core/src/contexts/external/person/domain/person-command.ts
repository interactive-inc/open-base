import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const reason = z.string().trim().min(1).max(3000)

/** メモの本文の上限の文字数。 */
export const MAX_PERSON_NOTE_BODY = 10000

/**
 * 社外の人物の版。氏名と任意の読み、状態を持つ。連絡先と所属は持たない。同名やメールアドレスの一致だけで人物を
 * 統合せず、社内の人とも自動で結び付けない。
 */
export const personCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  name: z.string().trim().min(1).max(200),
  kana: z.string().trim().min(1).max(200).nullable(),
  status: z.enum(["active", "inactive"]),
  reason,
})
export type PersonCommand = z.infer<typeof personCommandSchema>

/**
 * 社外の人物へのメモ。個人情報として読める人を絞る。人物は最初の版から変えず、取り下げ（retracted）たメモには版を
 * 足さない。本文は監査に含めない。
 */
export const personNoteCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  person_id: id,
  body: z.string().trim().min(1).max(MAX_PERSON_NOTE_BODY),
  status: z.enum(["active", "retracted"]),
  reason,
})
export type PersonNoteCommand = z.infer<typeof personNoteCommandSchema>
