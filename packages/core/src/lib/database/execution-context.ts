import type { RevisionPort } from "@open-base/core/lib/d1/revision-store"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import type { SystemDatabase } from "@open-base/core/lib/database/system-database"

/** 全業務の共通実行環境。HTTPではリクエストの同じDB接続をそのまま使う。 */
export type Context = SystemD1Context &
  Readonly<{
    env: Readonly<{ COMPANY_TIME_ZONE?: string; NOW?: string }>
    var: Readonly<{
      database: SystemDatabase
      revisions: RevisionPort
      wallTime: () => number
      uuid: () => string
      now: () => Date
      auditContext?: Readonly<{
        requestId: string
        clientName: "web" | "cli" | "api" | "system"
        clientIp: string | null
        externalRequestId: string | null
      }>
    }>
  }>
