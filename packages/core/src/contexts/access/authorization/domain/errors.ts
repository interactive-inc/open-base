import { DomainError } from "@open-base/core/lib/errors"

const invalidIamRoleReasons = Object.freeze([
  "duplicate_permissions",
  "invalid_shape",
  "managed_role_mutation",
  "permissions_not_sorted",
  "update_before_creation",
  "update_before_last_update",
] as const)

type InvalidIamRoleReason = (typeof invalidIamRoleReasons)[number]

const invalidRoleBindingReasons = Object.freeze([
  "invalid_shape",
  "revocation_before_creation",
] as const)

type InvalidRoleBindingReason = (typeof invalidRoleBindingReasons)[number]

export class InvalidIamRoleError extends DomainError {
  readonly code = "invalid_iam_role" as const

  constructor(
    readonly reason: InvalidIamRoleReason,
    cause?: unknown,
  ) {
    super("invalid_iam_role", { cause })
    this.name = "InvalidIamRoleError"
    Object.freeze(this)
  }
}

export class InvalidRoleBindingError extends DomainError {
  readonly code = "invalid_role_binding" as const

  constructor(
    readonly reason: InvalidRoleBindingReason,
    cause?: unknown,
  ) {
    super("invalid_role_binding", { cause })
    this.name = "InvalidRoleBindingError"
    Object.freeze(this)
  }
}

type InvalidApplicationReason =
  | "duplicate_permissions"
  | "foreign_permission"
  | "invalid_shape"
  | "update_before_creation"
  | "update_before_last_update"

export class InvalidApplicationError extends DomainError {
  readonly code = "invalid_application" as const

  constructor(
    readonly reason: InvalidApplicationReason,
    cause?: unknown,
  ) {
    super("invalid_application", { cause })
    this.name = "InvalidApplicationError"
    Object.freeze(this)
  }
}
