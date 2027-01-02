import { z } from "zod"

/**
 * 外が正本の事実を写した版を、何で、いつ確かめたか。版の内容を確かめたことを表すので、次の版へは引き継がない。省いた版は、
 * 確かめていないと読む。根拠は、登記や公表された登録（registry）、相手か提供元の書類（document）、前から知っている連絡先で
 * 本人か相手に聞いた（self_reported）、公開のページか提供元の管理画面（website）、名刺（business_card）、その他（other）。
 */
export const sourceVerificationSchema = z.strictObject({
  evidence: z.enum(["registry", "document", "self_reported", "website", "business_card", "other"]),
  checked_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
})
