import type { SystemAttachmentScanContext } from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  SystemAuthorizationContext,
  SystemAttachmentStorageContext,
  SystemBootstrapContext,
  SystemEmailContext,
  SystemExternalIdentityContext,
  SystemJwtSecretContext,
  SystemPasswordHashContext,
  SystemPasswordCredentialResetContext,
  SystemRequestAuditContext,
  SystemSessionConfigurationContext,
} from "@open-base/core/system/identity/interface/ports/system-context"
import { createFactory } from "hono/factory"
import type { SystemNotificationVisibility } from "@/lib/system/ports/system-notification-visibility"
import type { SystemPasswordSessionPolicy } from "@/lib/system/ports/system-password-session-policy"

type SystemInterfaceContext = Context &
  SystemAttachmentStorageContext &
  SystemAttachmentScanContext &
  SystemAuthorizationContext &
  SystemBootstrapContext &
  SystemJwtSecretContext &
  SystemPasswordHashContext &
  SystemPasswordCredentialResetContext &
  SystemSessionConfigurationContext &
  SystemRequestAuditContext &
  SystemEmailContext &
  SystemExternalIdentityContext &
  Readonly<{
    var: Readonly<{
      systemNotificationVisibility?: SystemNotificationVisibility
      systemPasswordSessionPolicy?: SystemPasswordSessionPolicy
    }>
  }>

/** System InterfaceがHonoを利用するための、製品APIから独立した最小Env。 */
export type SystemHonoEnv = Readonly<{
  Bindings: SystemInterfaceContext["env"]
  Variables: SystemInterfaceContext["var"]
}>

export const systemFactory = createFactory<SystemHonoEnv>()

type MachineSessionEnvironment = Readonly<{
  Bindings: Readonly<{
    DB?: D1Database
    JWT_SECRET?: string
    NOW?: string | number
  }>
}>

export const machineSessionFactory = createFactory<MachineSessionEnvironment>()

export type SystemSessionHttpEnvironment = {
  Bindings: {
    DB?: D1Database
    NOW?: string | number
    PEPPER_SECRET?: string
    JWT_SECRET?: string
    SYSTEM_SESSION_TTL_SECONDS?: string
    SYSTEM_SESSION_MAX_LIFETIME_SECONDS?: string
  }
  Variables: {
    systemPasswordSessionPolicy?: SystemPasswordSessionPolicy
  }
}

export const sessionFactory = createFactory<SystemSessionHttpEnvironment>()
