import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/definitions/system-read-authentication.definition"
import type { AccessTokenClaims } from "@open-base/core/system/identity/domain/schemas/auth/access-token-claims.schema"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"

export type SystemAuthorizationContext = Readonly<{
  var: Readonly<{
    accountTokenVersion: number
    accountSessionFamilyId?: string | null
    permissions: ReadonlySet<string>
    scopedPermissions?: ReadonlyMap<string, ReadonlySet<string>>
    role: string
    roleKeys?: ReadonlyArray<string>
    userId: string
    systemAccessToken?: AccessTokenClaims
    bearerReadAuthentication?: SystemReadAuthentication
  }>
}>

export type SystemRequestAudit = Readonly<{
  requestId: string
  clientName: "web" | "cli" | "api" | "system"
  clientIp: string | null
  externalRequestId: string | null
}>

export type SystemRequestAuditContext = Readonly<{
  var: Readonly<{ auditContext: SystemRequestAudit }>
}>

export type SystemJwtSecretContext = Readonly<{
  env: Readonly<{ JWT_SECRET?: string }>
}>

export type SystemSessionConfigurationContext = Readonly<{
  env: Readonly<{
    SYSTEM_SESSION_TTL_SECONDS?: string
    SYSTEM_SESSION_MAX_LIFETIME_SECONDS?: string
  }>
}>

export type SystemExternalIdentityContext = Readonly<{
  env: Readonly<{
    IDENTITY_JWKS?: string
    IDENTITY_ISSUER?: string
    IDENTITY_AUDIENCE?: string
    IDENTITY_ACCESS_TOKEN_ISSUER?: string
    IDENTITY_ACCESS_TOKEN_AUDIENCE?: string
    // Service Binding RPC入口だけが受理するaud。未設定ならRPC入口は全て拒否する。
    SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE?: string
    IDENTITY_LOGIN_URL?: string
    API_ORIGIN?: string
  }>
}>

export type SystemPasswordHashContext = Readonly<{
  env: Readonly<{ PEPPER_SECRET?: string }>
}>

/** 管理者の資格情報の復旧に、合成側が所有する認証手段の失効を同じ保存単位で加える。 */
export type SystemPasswordCredentialResetContext = Readonly<{
  var: Readonly<{
    preparePasswordCredentialReset?: (accountId: AccountId) => ReadonlyArray<D1PreparedStatement>
  }>
}>

export type SystemBootstrapContext = Readonly<{
  env: Readonly<{ BOOTSTRAP_TOKEN?: string }>
}>

type SystemEmailAddress = Readonly<{
  name: string
  email: string
}>

type SystemEmailMessage = Readonly<{
  from: string | SystemEmailAddress
  to: string | SystemEmailAddress | ReadonlyArray<string | SystemEmailAddress>
  subject: string
  replyTo?: string | SystemEmailAddress
  cc?: string | SystemEmailAddress | ReadonlyArray<string | SystemEmailAddress>
  bcc?: string | SystemEmailAddress | ReadonlyArray<string | SystemEmailAddress>
  headers?: Readonly<Record<string, string>>
  text?: string
  html?: string
}>

export type SystemEmailSender = Readonly<{
  send(message: SystemEmailMessage): Promise<unknown>
}>

export type SystemEmailContext = Readonly<{
  env: Readonly<{
    EMAIL?: SystemEmailSender
    EMAIL_SENDER_NAME?: string
    INVITE_EMAIL_FROM?: string
    INVITE_EMAIL_SEND_ENABLED?: string
  }>
}>

export type SystemAttachmentStorageContext = Readonly<{
  env: Readonly<{
    ATTACHMENTS?: R2Bucket
    ATTACHMENT_KEKS?: string
  }>
}>
