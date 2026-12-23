import { z } from "zod"

/** 入れ物や項目の識別子。オブジェクトが元から持つ名前は、値と取り違えるため使わせない。 */
export const appKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,47}$/)
  .refine((key) => !Object.hasOwn(Object.prototype, key))
