import { ConflictError } from "@open-base/core/lib/errors"
import type { ResponseChangeValue } from "@open-base/core/talent/survey/domain/values/response-change.value"

type Props = Readonly<{ version: ResponseChangeValue; employeeId: string }>

/** 調査への回答の版。答えた調査とその版は変えない。 */
export class ResponseEntity {
  readonly version
  readonly employeeId

  constructor(props: Props) {
    this.version = props.version
    this.employeeId = props.employeeId
    Object.freeze(this)
  }

  /** 最初の回答。 */
  static open(command: ResponseChangeValue, employeeId: string) {
    if (command.expected_revision !== 0 || command.action !== "submit") {
      return new ConflictError("invalid_response_transition")
    }

    return new ResponseEntity({ version: command, employeeId })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.action === "withdraw" ? "withdrawn" : "submitted"
  }

  /** 次の版。撤回した回答は変えられない。 */
  change(command: ResponseChangeValue, employeeId: string) {
    if (
      this.employeeId !== employeeId ||
      command.id !== this.id ||
      command.expected_revision !== this.revision ||
      this.status === "withdrawn" ||
      command.survey_id !== this.version.survey_id ||
      command.survey_revision !== this.version.survey_revision ||
      command.action === "submit"
    ) {
      return new ConflictError("invalid_response_transition")
    }

    return new ResponseEntity({ version: command, employeeId })
  }
}
