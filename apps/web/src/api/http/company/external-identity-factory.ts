import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import { createFactory } from "hono/factory"

/** 外部の台帳から従業員を取り込む機械の入口に使う。 */
export const externalIdentityFactory = createFactory<
  SystemHonoEnv & { Bindings: { COMPANY_TIME_ZONE?: string } }
>()
