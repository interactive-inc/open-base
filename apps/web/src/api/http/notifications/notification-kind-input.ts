import { z } from "zod"

/** 通知の種類。業務の名前空間を頭に付ける。 */
export const notificationKindInputSchema = z
  .string()
  .min(3)
  .max(100)
  .regex(/^[a-z][a-z0-9_-]{0,62}:[a-z][a-z0-9_-]*(?:[.:][a-z][a-z0-9_-]*)*$/u)
