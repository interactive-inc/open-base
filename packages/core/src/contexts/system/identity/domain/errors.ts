import { DomainError } from "@open-base/core/lib/errors"

const invalidAccountReasons = Object.freeze([
  "account_closed",
  "invalid_closed_state",
  "invalid_shape",
  "token_version_exhausted",
  "transition_before_last_update",
  "update_before_creation",
] as const)

type InvalidAccountReason = (typeof invalidAccountReasons)[number]

const invalidIdentityBindingReasons = Object.freeze([
  "activation_before_creation",
  "invalid_shape",
  "revocation_before_activation",
  "revocation_before_creation",
] as const)

type InvalidIdentityBindingReason = (typeof invalidIdentityBindingReasons)[number]

type InvalidSystemPasswordReason = "password_too_long" | "password_too_short"

type InvalidSystemAccessTokenSecretReason = "missing" | "placeholder" | "too_short"

type InvalidSystemPrincipalReason =
  | "invalid_shape"
  | "invalid_subject"
  | "invalid_transition"
  | "update_before_creation"
  | "update_before_last_update"

export class InvalidAccountError extends DomainError {
  readonly code = "invalid_account" as const

  constructor(
    readonly reason: InvalidAccountReason,
    cause?: unknown,
  ) {
    super("invalid_account", { cause })
    this.name = "InvalidAccountError"
    Object.freeze(this)
  }
}

export class InvalidEmailError extends DomainError {
  readonly code = "invalid_email" as const

  constructor() {
    super("invalid_email")
    this.name = "InvalidEmailError"
    Object.freeze(this)
  }
}

export class InvalidIdentityBindingError extends DomainError {
  readonly code = "invalid_identity_binding" as const

  constructor(
    readonly reason: InvalidIdentityBindingReason,
    cause?: unknown,
  ) {
    super("invalid_identity_binding", { cause })
    this.name = "InvalidIdentityBindingError"
    Object.freeze(this)
  }
}

export class InvalidSystemAccessTokenSecretError extends DomainError {
  readonly code = "invalid_system_access_token_secret" as const

  constructor(readonly reason: InvalidSystemAccessTokenSecretReason) {
    super(reason)
    this.name = "InvalidSystemAccessTokenSecretError"
    Object.freeze(this)
  }
}

export class InvalidSystemPasswordError extends DomainError {
  readonly code = "invalid_system_password" as const

  constructor(readonly reason: InvalidSystemPasswordReason) {
    super(reason)
    this.name = "InvalidSystemPasswordError"
    Object.freeze(this)
  }
}

export class InvalidSystemPrincipalError extends DomainError {
  readonly code = "invalid_system_principal" as const

  constructor(
    readonly reason: InvalidSystemPrincipalReason,
    cause?: unknown,
  ) {
    super("invalid_system_principal", { cause })
    this.name = "InvalidSystemPrincipalError"
    Object.freeze(this)
  }
}
