import { DomainError } from "@open-base/core/lib/errors"

/** 段階に要る人数の判断者を、今の会社から集められない。 */
export class UnresolvableWorkflowStepError extends DomainError {
  constructor(readonly stepKey: string) {
    super(`workflow step has insufficient active approvers: ${stepKey}`)
    this.name = "UnresolvableWorkflowStepError"
    Object.freeze(this)
  }
}

/** 段階を通るかを、申請の本文から決められない。 */
export class UndecidableWorkflowStepError extends DomainError {
  constructor(stepKey: string, field: string) {
    super(`workflow step condition cannot be decided: ${stepKey}: ${field}`)
    this.name = "UndecidableWorkflowStepError"
    Object.freeze(this)
  }
}
