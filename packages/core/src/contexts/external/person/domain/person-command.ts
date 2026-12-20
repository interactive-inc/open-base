import { z } from "zod"
import { externalLinksSchema } from "@open-base/core/lib/validation/external-link.schema"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()
const name = z.string().trim().min(1).max(200)
const kana = z.string().trim().min(1).max(200).nullable()

/** メモの本文の上限の文字数。 */
export const MAX_PERSON_NOTE_BODY = 10000
/** 一人の人物が持てる別名の上限。 */
export const MAX_PERSON_ALIASES = 20

const aliases = z
  .array(name)
  .max(MAX_PERSON_ALIASES)
  .refine((items) => new Set(items).size === items.length, "duplicate aliases")

/**
 * 社外の人物の版。氏名と任意の読み、別名、外部リンク、状態を持つ。連絡先と所属は持たない。外部リンクは別のシステムで
 * 同じ人物を指す種類と ID の組で、別の人物の最新の版が持つ外部リンクは持てない。別名と外部リンクを省いた版は前の版の
 * 値を引き継ぎ、空の並びを渡すとすべて外す。同名やメールアドレスの一致だけで人物を統合せず、社内の人とも自動で
 * 結び付けない。
 */
export const personCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  name,
  kana,
  aliases: aliases.optional(),
  links: externalLinksSchema.optional(),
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

/**
 * 外部リンクで人物を探し、無ければ作る登録。渡した外部リンクのどれかを最新の版に持つ人物があれば、足りない外部リンクと、
 * 渡した氏名を含む別名を足す。氏名、読み、状態は変えない。照合は外部リンクの種類と ID の完全一致だけで、氏名の一致では
 * 照合しない。メールアドレスは種類 `email` の外部リンクとして明示的に渡したときだけ照合に使い、連絡先の記録とは
 * 突き合わせない。
 */
export const personRegistrationSchema = z.strictObject({
  name,
  kana: kana.default(null),
  aliases: aliases.default([]),
  links: externalLinksSchema.min(1),
  reason,
})
export type PersonRegistration = z.infer<typeof personRegistrationSchema>
