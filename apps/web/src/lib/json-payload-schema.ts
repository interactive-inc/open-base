import { z } from "zod"

/**
 * 形を決めずに受け取る JSON。`z.unknown()` は項目が無くても通すので、未指定だけを断る。
 * 大きさは要求の本文の上限で断るので、ここでは測らない。
 */
export const jsonPayloadSchema = z
  .unknown()
  .refine((value) => value !== undefined, { message: "payload is required" })
