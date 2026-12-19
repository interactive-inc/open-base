import { DomainError } from "@open-base/core/lib/errors"

export const invalidIamGraphReasons = Object.freeze([
  "duplicate_binding_id",
  "duplicate_role_id",
  "invalid_shape",
  "unknown_binding_role",
] as const)

export type InvalidIamGraphReason = (typeof invalidIamGraphReasons)[number]

export const invalidIamRoleReasons = Object.freeze([
  "duplicate_permissions",
  "invalid_shape",
  "managed_role_mutation",
  "permissions_not_sorted",
  "update_before_creation",
  "update_before_last_update",
] as const)

export type InvalidIamRoleReason = (typeof invalidIamRoleReasons)[number]

export const invalidRoleBindingReasons = Object.freeze([
  "invalid_shape",
  "revocation_before_creation",
  "transition_before_last_update",
] as const)

export type InvalidRoleBindingReason = (typeof invalidRoleBindingReasons)[number]

export class InvalidIamGraphError extends DomainError {
  readonly code = "invalid_iam_graph" as const

  constructor(readonly reason: InvalidIamGraphReason) {
    super("invalid_iam_graph")
    this.name = "InvalidIamGraphError"
    Object.freeze(this)
  }
}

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
