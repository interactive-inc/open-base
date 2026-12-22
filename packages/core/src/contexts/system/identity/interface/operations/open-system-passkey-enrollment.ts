import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-passkey-enrollment.adapter"

export type SystemPasskeyEnrollmentPort = Readonly<{
  readonly prepare: SystemPasskeyEnrollmentAdapter["prepare"]
}>

export const OpenSystemPasskeyEnrollment: new (c: Context) => SystemPasskeyEnrollmentPort =
  SystemPasskeyEnrollmentAdapter
