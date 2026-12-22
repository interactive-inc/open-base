import type { SystemSessionAuditContext } from "@open-base/core/system/audit/domain/values/audit/system-session-audit-context.value"
import type { AccountSessionRejection } from "@open-base/core/system/identity/domain/services/account-session.service"
import type { SessionFamilyId } from "@open-base/core/system/identity/lib/authentication/session-family-id"
import type { SessionId } from "@open-base/core/system/identity/lib/authentication/session-id"
import type { SessionTokenHash } from "@open-base/core/system/identity/lib/authentication/session-token-hash"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

export type SystemSessionMaterial = Readonly<{
  generateSessionId: () => SessionId | Error
  generateFamilyId: () => SessionFamilyId | Error
  generateRawToken: () => string | Error
  hashRawToken: (rawToken: string) => Promise<SessionTokenHash | Error>
}>

export type SystemAccessTokenIssuer = Readonly<{
  issue: (
    input: Readonly<{
      accountId: AccountId
      tokenVersion: number
      sessionFamilyId?: SessionFamilyId
      now: Date
    }>,
  ) => Promise<string | Error>
}>

export type IssueSystemSessionCommand = Readonly<{
  accountId: AccountId
  tokenVersion: number
  now: Date
  auditContext: SystemSessionAuditContext
}>

export type IssueSystemSessionResult =
  | Readonly<{
      kind: "issued"
      accountId: AccountId
      tokenVersion: number
      accessToken: string
      rawToken: string
      sessionId: SessionId
      expiresAt: Date
    }>
  | Readonly<{
      kind: "rejected"
      reason: AccountSessionRejection | "account_not_found"
    }>

export type SystemSessionIssuer = Readonly<{
  execute: (command: IssueSystemSessionCommand) => Promise<IssueSystemSessionResult | Error>
}>
