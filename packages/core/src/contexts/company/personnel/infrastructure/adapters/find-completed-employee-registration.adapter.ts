import type { Context } from "@open-base/core/lib/database/execution-context"
import { type ApplicationError, ConflictError, UnexpectedError } from "@open-base/core/lib/errors"
import { FindRegisteredEmployeeByOperationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-registered-employee-by-operation.adapter"
import { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"

type Props = Readonly<{
  idempotencyKey: string
  payloadFingerprint: string
  actorAccountId: string
  employeeCode: string
  employeeName: string
  email: string
  /** ロールを付けない登録なら `null`。 */
  roleKey: string | null
  provider: "password" | "passkey" | "oidc"
  /** パスキーでは照合する主体が無い。 */
  subject: string | null
}>

/**
 * 同じ冪等キーの従業員登録が完了しているかを返す。登録内容が違えば競合を返す。
 * 登録内容だけで同じ要求かを判断し、パスキーの招待は照合しない。
 */
export class FindCompletedEmployeeRegistrationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean | ApplicationError> {
    try {
      const registered = await new FindRegisteredEmployeeByOperationAdapter(this.c).find(
        props.idempotencyKey,
      )

      if (registered instanceof Error) {
        return new UnexpectedError("完了済み従業員登録を検証できません", { cause: registered })
      }

      if (registered === null) {
        return false
      }

      const credential = await new SystemAccountProvisioning(this.c).readRegistration({
        accountId: registered.accountId,
        roleKey: props.roleKey === null ? null : `company:${props.roleKey}`,
        provider: props.provider,
        subject: props.subject,
      })

      if (credential instanceof Error) {
        return new UnexpectedError("完了済み従業員登録を検証できません", { cause: credential })
      }

      if (credential.email === null) {
        return new UnexpectedError("完了済み従業員登録のSystem資格情報が見つかりません")
      }

      const isSame =
        registered.kind === "hire" &&
        registered.payloadFingerprint === props.payloadFingerprint &&
        registered.recordedByAccountId === props.actorAccountId &&
        registered.employeeCode === props.employeeCode &&
        registered.officialName === props.employeeName &&
        credential.email.toLocaleLowerCase("en-US") === props.email.toLocaleLowerCase("en-US") &&
        credential.hasExpectedRole

      return isSame
        ? true
        : new ConflictError(
            "Idempotency-Key is already used by another employee registration",
            "idempotency_conflict",
          )
    } catch (cause) {
      return new UnexpectedError("完了済み従業員登録を検証できません", { cause })
    }
  }
}
