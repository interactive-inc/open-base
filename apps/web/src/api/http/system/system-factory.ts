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
  SystemExternalIdentityContext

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
