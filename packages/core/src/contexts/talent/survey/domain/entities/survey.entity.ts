import { ConflictError } from "@open-base/core/lib/errors"
import type { SurveyChangeValue } from "@open-base/core/talent/survey/domain/values/survey-change.value"

type Props = Readonly<{ version: SurveyChangeValue; employeeId: string }>

/** 調査の版。下書きで内容を決め、公開した後は締めるか取り消すことしかできない。 */
export class SurveyEntity {
  readonly version
  readonly employeeId

  constructor(props: Props) {
    this.version = props.version
    this.employeeId = props.employeeId
    Object.freeze(this)
  }

  /** 最初の版。下書きから始める。 */
  static open(command: SurveyChangeValue, employeeId: string, now: Date) {
    if (command.expected_revision !== 0 || command.action !== "draft") {
      return new ConflictError("invalid_survey_transition")
    }

    return new SurveyEntity({ version: command, employeeId }).checked(now)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.status
  }

  /** 次の版。 */
  change(command: SurveyChangeValue, employeeId: string, now: Date) {
    if (
      this.employeeId !== employeeId ||
      command.id !== this.id ||
      command.expected_revision !== this.revision ||
      this.status === "cancelled" ||
      this.status === "closed"
    ) {
      return new ConflictError("invalid_survey_transition")
    }

    if (this.status === "open" && command.action !== "close" && command.action !== "cancel") {
      return new ConflictError("invalid_survey_transition")
    }

    if (this.status === "draft" && command.action === "close") {
      return new ConflictError("invalid_survey_transition")
    }

    if (command.action !== "draft" && !command.hasSameContent(this.version)) {
      return new ConflictError("invalid_survey_transition")
    }

    return new SurveyEntity({ version: command, employeeId }).checked(now)
  }

  /** 招待された人か。 */
  isInvited(employeeId: string) {
    return this.version.participants.includes(employeeId)
  }

  /** 公開中で、締切の前か。 */
  acceptsResponsesAt(at: Date) {
    return this.status === "open" && this.version.deadline > at.toISOString()
  }

  /** 作成した人は回答者になれない。下書きと公開では締切が先の日時になる。 */
  private checked(now: Date) {
    if (
      this.isInvited(this.employeeId) ||
      ((this.status === "open" || this.status === "draft") &&
        this.version.deadline <= now.toISOString())
    ) {
      return new ConflictError("invalid_survey_transition")
    }

    return this
  }
}
