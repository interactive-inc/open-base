export type SystemCapabilityName = (typeof SYSTEM_CAPABILITY_NAMES)[number]

export const SYSTEM_CAPABILITY_NAMES = Object.freeze([
  "attachments",
  "audit",
  "auth",
  "batch",
  "configuration",
  "events",
  "http",
  "iam",
  "idempotency",
  "identity",
  "integration",
  "notifications",
  "oauth",
  "records",
  "work",
  "workflow",
] as const)

export const REQUIRED_SYSTEM_CAPABILITY_NAMES = Object.freeze([
  "audit",
  "auth",
  "configuration",
  "http",
  "iam",
  "identity",
] as const) satisfies ReadonlyArray<SystemCapabilityName>
