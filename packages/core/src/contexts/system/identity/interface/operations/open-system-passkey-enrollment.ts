import { SystemPasskeyEnrollmentAdapter } from "@/contexts/system/identity/infrastructure/adapters/auth/system-passkey-enrollment.adapter"

export type SystemPasskeyEnrollmentPort = Pick<SystemPasskeyEnrollmentAdapter, "prepare">

export function openSystemPasskeyEnrollment(
  ...args: ConstructorParameters<typeof SystemPasskeyEnrollmentAdapter>
): SystemPasskeyEnrollmentPort {
  const target = new SystemPasskeyEnrollmentAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
