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
} from "@open-base/core/system/identity/configuration/system-context"
import type {
  SystemClockContext,
  SystemD1Context,
  SystemDatabaseContext,
} from "@open-base/core/lib/database/execution-context"
import { createFactory } from "hono/factory"
import type { SystemNotificationVisibility } from "@/lib/system/ports/system-notification-visibility"
import type { SystemPasswordSessionPolicy } from "@/lib/system/ports/system-password-session-policy"

type SystemInterfaceContext = SystemDatabaseContext &
  SystemD1Context &
  SystemAttachmentStorageContext &
  SystemClockContext &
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
