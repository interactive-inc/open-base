import { z } from "zod"

const scopeSchema = z.union([z.literal("*"), z.uuid().lowercase()])

/** 開示条件の最新版を読む依頼。 */
export const auditDisclosureScopeInputSchema = z.strictObject({ scope: scopeSchema })
