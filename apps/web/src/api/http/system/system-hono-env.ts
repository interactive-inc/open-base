import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { AttachmentContentScanner } from "@open-base/core/attachment/attachment/domain/services/attachment-content-scanner.service"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemReadAuthentication } from "@open-base/core/access/identity/domain/values/system-read-authentication.value"
import type { SystemRequestAudit } from "@open-base/core/access/identity/domain/values/system-request-audit.value"
import type { PasswordResetEmailAdapter } from "@open-base/core/access/identity/infrastructure/adapters/password-reset-email.adapter"
import type { ResolveBearerAccount } from "@open-base/core/access/identity/interface/queries/resolve-bearer-account"

/** 認証と認可のmiddlewareが、要求ごとに確かめて載せる値。 */
type SystemRequestVariables = Readonly<{
  accountTokenVersion: number
  accountSessionFamilyId?: string | null
  permissions: ReadonlySet<string>
  scopedPermissions?: ReadonlyMap<string, ReadonlySet<string>>
  role: string
  roleKeys?: ReadonlyArray<string>
  userId: AccountIdValue["value"]
  /** 配備が渡す添付の検査器。無ければ添付は検査待ちのまま残る。 */
  attachmentScanner?: AttachmentContentScanner
  auditContext: SystemRequestAudit
  bearerReadAuthentication?: SystemReadAuthentication
  /** このリポジトリが発行したaccess tokenで来たときだけ持つ、署名を検証済みのclaim。 */
  systemAccessToken?: Readonly<{
    sub: AccountIdValue["value"]
    ver: number
    issuedAtMs: number
    machineCredentialId?: string
  }>
  /** 管理者の資格情報の復旧に、合成側が所有する認証手段の失効を同じ保存単位で加える。 */
  preparePasswordCredentialReset?: (
    accountId: AccountIdValue["value"],
  ) => ReadonlyArray<D1PreparedStatement>
}>

/** 配備の設定のうち、SystemのHTTPの入口が読むもの。 */
type SystemBindings = Readonly<{
  PEPPER_SECRET?: string
  BOOTSTRAP_TOKEN?: string
  API_ORIGIN?: string
  ATTACHMENTS?: R2Bucket
  ATTACHMENT_KEKS?: string
  ATTACHMENT_SCAN_NOT_CONFIGURED?: string
}> &
  Parameters<PasswordResetEmailAdapter["send"]>[0]["env"] &
  Parameters<ResolveBearerAccount["resolve"]>[0]["env"]

type SystemInterfaceContext = Context &
  Readonly<{ env: SystemBindings; var: SystemRequestVariables }>

/** System InterfaceがHonoを利用するための、製品APIから独立した最小Env。 */
export type SystemHonoEnv = Readonly<{
  Bindings: SystemInterfaceContext["env"]
  Variables: SystemInterfaceContext["var"]
}>
