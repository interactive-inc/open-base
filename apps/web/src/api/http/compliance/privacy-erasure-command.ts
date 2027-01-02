import { z } from "zod"

const id = z.uuid().lowercase()
const text = (max: number) => z.string().trim().min(1).max(max)

/** 利用者が消去できない理由として申し出られる区分。保存期間の衝突は所有する業務が判断する。 */
const declaredBlock = z.strictObject({
  reason_kind: z.enum(["legal_hold", "statutory_retention", "other"]),
  detail: text(1000),
})

/**
 * 消去の引き渡しの依頼。従業員は会社と従業員台帳の個人データの消去の申請に、問い合わせは問い合わせの消去に渡し、
 * この業務は直接消さない。株主名簿の記載は請求者の人物に結び付いていることを確かめ、名簿に残す義務（会社法121条、
 * 125条）による消せない理由を残す。保全や法定の保存の義務で消せないと分かっているときは `blocked` で理由だけを残す。
 */
export const privacyErasureCommandSchema = z.strictObject({
  id: id,
  request_id: id,
  target: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("employee"),
      employee_id: z.string().regex(/^\S{1,128}$/),
      template_code: text(100),
    }),
    z.strictObject({
      type: z.literal("inquiry"),
      inquiry_id: id,
      basis: z.enum(["retention_expired", "individual_number", "requester_request"]),
    }),
    z.strictObject({ type: z.literal("shareholder"), shareholder_id: id }),
    z.strictObject({
      type: z.literal("other"),
      owner: text(100),
      description: text(1000),
    }),
  ]),
  blocked: declaredBlock.nullable(),
})
