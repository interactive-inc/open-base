import { z } from "zod"

const id = z.uuid().lowercase()

/** 消去の引き渡しの依頼。個人情報の請求の対応の記録の識別子を根拠に持つ。 */
export const healthErasureCommandSchema = z.strictObject({
  employee_id: id,
  privacy_action_id: id,
})
export type HealthErasureCommand = z.infer<typeof healthErasureCommandSchema>
