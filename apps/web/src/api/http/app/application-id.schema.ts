import { appKeySchema } from "@/api/http/app/app-key.schema"
import { z } from "zod"

/** アプリの識別子。ほかの業務の台帳に項目を足すアプリは、決めた名前だけを受け付ける。 */
export const applicationIdSchema = z.union([appKeySchema, z.enum(["ext:customer", "ext:offering"])])
