import { DomainError } from "@open-base/core/lib/errors"

type InvalidSystemProposalCode =
  | "digest_mismatch"
  | "invalid_chronology"
  | "invalid_json"
  | "invalid_shape"
  | "payload_too_large"

const invalidSystemWorkflowReasons = Object.freeze([
  "invalid_shape",
  "invalid_chronology",
  "invalid_transition",
  "duplicate_candidate",
  "candidate_excluded",
  "attestation_mismatch",
  "duplicate_attestation",
  "ineligible_decider",
  "decision_pending",
  "delegation_to_self",
  "authorization_expired",
  "authorization_already_used",
  "proposal_digest_mismatch",
] as const)

type InvalidSystemWorkflowReason = (typeof invalidSystemWorkflowReasons)[number]

export class InvalidSystemProposalError extends DomainError {
  readonly code: InvalidSystemProposalCode

  constructor(code: InvalidSystemProposalCode, options?: ErrorOptions) {
    super(code, options)
    this.name = "InvalidSystemProposalError"
    this.code = code
  }
}

export class InvalidSystemWorkflowError extends DomainError {
  readonly code = "invalid_system_workflow"

  constructor(
    readonly reason: InvalidSystemWorkflowReason,
    cause?: unknown,
  ) {
    super("invalid_system_workflow", { cause })
    this.name = "InvalidSystemWorkflowError"
    Object.freeze(this)
  }
}

/** 手続きの入力schemaに合わない本文。 */
export class InvalidProcedurePayloadError extends DomainError {
  readonly code = "invalid_procedure_payload" as const

  constructor(message: string) {
    super(message)
    this.name = "InvalidProcedurePayloadError"
    Object.freeze(this)
  }
}
