import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
} from "@open-base/core/lib/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ReadOrganizationLifecycleRevision } from "@open-base/core/company/organization/interface/queries/read-organization-lifecycle-revision"
import { InitialAccountProfile } from "@open-base/core/company/profile/interface/operations/initial-account-profile"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"
import { ReadSystemRoles } from "@open-base/core/system/authorization/interface/queries/read-system-roles"
import { SystemPasskeyEnrollment } from "@open-base/core/system/identity/interface/operations/system-passkey-enrollment"
import { PersonnelWriteFailureAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-write-failure.adapter"

type AccountProps = Readonly<{
  issuedByAccountId: AccountIdValue["value"]
  credential:
    | Readonly<{ provider: "passkey" }>
    | Readonly<{ provider: "password" | "oidc"; subject: string; passwordHash: string | null }>
  email: string
  displayName: string
  /** `null` ならロールを付けない。 */
  roleId: IamRoleIdValue["value"] | null
  now: Date
}>

type PreparedAccount = Readonly<{
  accountId: AccountIdValue["value"]
  /** 発令が作る従業員との対応付けより前に置く。 */
  accountStatement: D1PreparedStatement
  /** プロフィール、Identity、選んだRole、招待。従業員より後に置く。 */
  identityStatements: ReadonlyArray<D1PreparedStatement>
  passkeyEnrollment: Readonly<{ token: string; expiresAt: Date }> | null
}>

/** 従業員の登録に要る確認を読み、入社発令、Account、Identity、選んだRole、対応付け、招待を一つのD1 batchで保存する。 */
export class EmployeeRegistrationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findRole(key: string) {
    const roles = await new ReadSystemRoles(this.c).execute()

    if (roles instanceof Error) {
      return new UnexpectedError("System Roleを取得できません", { cause: roles })
    }

    return roles.find((role) => role.key === key) ?? null
  }

  /** 従業員コードとメールアドレスが未使用かを確かめる。 */
  async validateUnused(
    props: Readonly<{ employeeCode: string; email: string }>,
  ): Promise<ApplicationError | null> {
    const found = await Promise.all([
      new CompanyEmployeeDirectory(this.c).findByCode(props.employeeCode),
      new SystemAccountProvisioning(this.c).hasRegisteredEmail(props.email),
    ])

    const employee = found[0]
    const isEmailRegistered = found[1]

    if (employee instanceof Error) {
      return new UnexpectedError("従業員コードを検査できません", { cause: employee })
    }

    if (employee !== null) {
      return new ConflictError("employee code already exists", "employee_code_conflict")
    }

    if (isEmailRegistered instanceof Error) {
      return new UnexpectedError("メールの登録状態を確認できません", { cause: isEmailRegistered })
    }

    return isEmailRegistered ? new ConflictError("email already exists", "email_conflict") : null
  }

  /** 組織の版。まだ組織の変更が無ければ0を返す。 */
  async readOrganizationRevision(): Promise<number | UnexpectedError> {
    const revision = await new ReadOrganizationLifecycleRevision(this.c).execute()

    return revision instanceof Error
      ? new UnexpectedError("人事情報を確認できません", { cause: revision })
      : (revision ?? 0)
  }

  /** Account、プロフィール、Identity、選んだRoleと、パスキーなら登録用の招待を保存する文を準備する。 */
  async prepareAccount(props: AccountProps): Promise<PreparedAccount | UnexpectedError> {
    const system = new SystemAccountProvisioning(this.c).prepare({
      actorAccountId: props.issuedByAccountId,
      ...props.credential,
      email: props.email,
      roleId: props.roleId,
      now: props.now,
    })

    if (system instanceof Error) {
      return new UnexpectedError("System Accountを準備できません", { cause: system })
    }

    const enrollment =
      props.credential.provider === "passkey"
        ? await new SystemPasskeyEnrollment(this.c).prepare({
            accountId: system.accountId,
            identityId: system.identityId,
            reason: "provisioning",
            issuedByAccountId: props.issuedByAccountId,
            now: props.now,
          })
        : null

    if (enrollment instanceof Error) {
      return new UnexpectedError("パスキー招待を準備できません", { cause: enrollment })
    }

    return {
      accountId: system.accountId,
      accountStatement: system.accountStatement,
      identityStatements: [
        new InitialAccountProfile(this.c).prepare({
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          accountId: system.accountId,
          displayName: props.displayName,
          at: props.now.getTime(),
        }),
        ...system.identityStatements,
        ...(enrollment?.statements ?? []),
      ],
      passkeyEnrollment:
        enrollment === null ? null : { token: enrollment.token, expiresAt: enrollment.expiresAt },
    }
  }

  async write(
    statements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<null | ConflictError | ForbiddenError | UnexpectedError> {
    try {
      const executions = await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        ...statements,
      ])

      return executions.some((execution) => !execution.success)
        ? new UnexpectedError("従業員登録transactionが完了しませんでした")
        : null
    } catch (cause) {
      if (new PersonnelWriteFailureAdapter(this.c).isConflict(cause)) {
        return new ConflictError(
          "登録中にCompanyの状態が変更されました",
          "employee_registration_conflict",
        )
      }

      const message = cause instanceof Error ? cause.message : String(cause)

      if (message.includes("UNIQUE constraint")) {
        return new ConflictError("employee code or email already exists", "employee_code_conflict")
      }

      if (message.includes("integer overflow")) {
        return new ForbiddenError("登録中に権限が変更されました", "forbidden")
      }

      return new UnexpectedError("従業員を登録できません", { cause })
    }
  }
}
