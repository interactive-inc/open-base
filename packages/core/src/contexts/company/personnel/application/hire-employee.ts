import type { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import type { EmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-registration.adapter"
import type { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import type { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import type { FindCompletedEmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-completed-employee-registration.adapter"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
  ValidationError,
} from "@open-base/core/lib/errors"
import { PasswordHashValue } from "@open-base/core/system/identity/domain/values/password-hash.value"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/system-password.value"

type Deps = Readonly<{
  completedRegistration: FindCompletedEmployeeRegistrationAdapter
  completion: PersonnelActionCompletionAdapter
  persistence: PersonnelActionPersistenceAdapter
  registration: EmployeeRegistrationAdapter
}>

type SignInMethod = "password" | "passkey" | "oidc"

type Props = Readonly<{
  session: CompanySessionValue
  action: Readonly<{
    kind: "hire"
    employmentType: EmploymentTypeValue["type"]
    employeeCode: string
    employeeName: string
    eventOn: CalendarDate
    departmentCode?: string | null
    positionReference?: {
      organizationId: string
      organizationRevision: number
      resourceId: string
      resourceRevision: number
      code: string
      effectiveOn: string
    }
    positionTitle?: string | null
    managerEmployeeCode?: string | null
  }>
  expectedCompanyRevision?: number
  /** 配備の設定が不正なら null。 */
  signInMethod: SignInMethod | null
  passwordPepper?: string
  email: string
  password?: string
  oidcSubject?: string
  roleKey: "member" | "manager" | "hr" | "root"
  idempotencyKey: string
  now: Date
}>

type HiredEmployee = Readonly<{
  code: string
  name: string
  departmentName: string | null
  positionTitle: string | null
  email: string
  role: Props["roleKey"]
  replayed: boolean
  /** 再送では招待を返さない。必要なら招待を発行し直す。 */
  passkeyEnrollment: Readonly<{ token: string; expiresAt: Date }> | null
}>

/**
 * 入社の発令、System Account、選んだ方式のIdentity、Role、対応付けを一つのD1 batchで作る。
 * パスキー方式では登録用の招待も同時に作る。
 */
export class HireEmployee {
  /** 全従業員が持つ基準のロール。割り当てに employee:assign_role を求めない。 */
  private static readonly baselineRoleKey = "member"
  private static readonly minimumPepperLength = 16

  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<HiredEmployee | ApplicationError> {
    const forbidden = this.authorize(props)

    if (forbidden !== null) {
      return forbidden
    }

    const method = this.validateSignIn(props)

    if (method instanceof ApplicationError) {
      return method
    }

    const role = await this.readGrantableRole(props)

    if (role instanceof ApplicationError) {
      return role
    }

    // 組織の版は送られてこない。ここで読んだ今の版を入れると、再送が最初の結果と合わなくなる。
    const payloadFingerprint = await new FingerprintPersonnelActionService().fingerprint({
      employee: `prospective:${props.action.employeeCode}`,
      action: props.action,
      expected: { company: props.expectedCompanyRevision, employee: 0, organization: null },
    })

    const replay = await this.findCompleted(props, method, payloadFingerprint)

    if (replay !== null) {
      return replay
    }

    const conflict = await this.deps.registration.validateUnused({
      employeeCode: props.action.employeeCode,
      email: props.email,
    })

    if (conflict !== null) {
      return conflict
    }

    const lifecycleRevision = await this.deps.registration.readOrganizationRevision()

    if (lifecycleRevision instanceof ApplicationError) {
      return lifecycleRevision
    }

    const prepared = await this.deps.completion.prepare({
      session: props.session,
      employeeId: null,
      input: props.action,
      sourceApplicationId: null,
      idempotencyKey: props.idempotencyKey,
      requestedByEmployeeId: props.session.employeeId,
      expectedCompanyRevision: props.expectedCompanyRevision,
      expectedEmployeeRevision: 0,
      expectedOrganizationRevision: lifecycleRevision,
      payloadFingerprint,
    })

    if (prepared instanceof CompanyOperationError) {
      const completed = await this.findCompleted(props, method, payloadFingerprint)

      return completed ?? this.toFailure("入社発令を準備できません", prepared)
    }

    const passwordHash = method === "password" ? await this.hashPassword(props) : null

    if (passwordHash instanceof ApplicationError) {
      return passwordHash
    }

    const account = await this.deps.registration.prepareAccount({
      issuedByAccountId: props.session.accountId,
      credential:
        method === "passkey"
          ? { provider: method }
          : { provider: method, subject: this.toSubject(props, method), passwordHash },
      email: props.email,
      displayName: props.action.employeeName,
      roleId: role.id,
      now: props.now,
    })

    if (account instanceof ApplicationError) {
      return account
    }

    const companyStatements = await this.deps.persistence.prepare({
      ...prepared.persistence,
      prospectiveEmployee: {
        ...prepared.persistence.prospectiveEmployee!,
        email: props.email,
        accountId: account.accountId,
      },
    })

    if (companyStatements instanceof CompanyOperationError) {
      return this.toFailure("入社発令を保存用に変換できません", companyStatements)
    }

    const failure = await this.deps.registration.write([
      account.accountStatement,
      ...companyStatements,
      ...account.identityStatements,
    ])

    if (failure !== null) {
      const completed = await this.findCompleted(props, method, payloadFingerprint)

      return completed ?? failure
    }

    return {
      ...this.toHiredEmployee(props),
      replayed: false,
      passkeyEnrollment: account.passkeyEnrollment,
    }
  }

  private authorize(props: Props): ForbiddenError | null {
    if (
      !props.session.hasPermission("employee:create") ||
      !props.session.hasPermission("employee:lifecycle:apply") ||
      !props.session.hasPermission("account:manage") ||
      !props.session.hasPermission("iam:write")
    ) {
      return new ForbiddenError(
        "従業員、入社発令、System Accountを作成する権限が必要です",
        "forbidden",
      )
    }

    if (
      props.roleKey !== HireEmployee.baselineRoleKey &&
      !props.session.hasPermission("employee:assign_role")
    ) {
      return new ForbiddenError("このRoleを割り当てる権限がありません", "forbidden")
    }

    return null
  }

  /** 配備の方式と、受け取った資格情報の組み合わせを確かめる。 */
  private validateSignIn(props: Props): SignInMethod | ValidationError {
    if (props.signInMethod === null) {
      return new ValidationError("認証方式の設定が不正です", "invalid_sign_in_method")
    }

    if (props.signInMethod === "oidc" && !props.oidcSubject?.trim()) {
      return new ValidationError("外部認証の主体が必要です", "identity_subject_required")
    }

    if (props.signInMethod !== "password" && props.password !== undefined) {
      return new ValidationError("この方式ではパスワードを使いません", "unexpected_password")
    }

    if (props.signInMethod !== "oidc" && props.oidcSubject !== undefined) {
      return new ValidationError("この方式では外部認証の主体を使いません", "unexpected_subject")
    }

    return props.signInMethod
  }

  /** 登録者が持つ権限の範囲にあり、ほかの人へ権限を付与できないロールを返す。 */
  private async readGrantableRole(props: Props) {
    const role = await this.deps.registration.findRole(`company:${props.roleKey}`)

    if (role instanceof ApplicationError) {
      return role
    }

    if (role === null) {
      return new ValidationError("Roleが見つかりません", "role_unavailable")
    }

    if (!role.permissionKeys.every((permission) => props.session.hasPermission(permission))) {
      return new ForbiddenError("保持していない権限を含むRoleは割り当てられません", "forbidden")
    }

    return role.canGrantRoles
      ? new ForbiddenError(
          "権限を付与できるRoleは登録と同時に割り当てられません。登録した後に割り当ててください",
          "forbidden",
        )
      : role
  }

  private async hashPassword(props: Props): Promise<string | ApplicationError> {
    const password = SystemPasswordValue.create(props.password ?? "")

    if (!(password instanceof SystemPasswordValue)) {
      return new ValidationError("パスワードの形式が不正です", "invalid_password")
    }

    if (
      props.passwordPepper === undefined ||
      props.passwordPepper.length < HireEmployee.minimumPepperLength
    ) {
      return new UnexpectedError("パスワード認証の設定がありません")
    }

    const passwordHash = await PasswordHashValue.derive(
      password.toString(),
      props.passwordPepper,
    ).catch((cause: unknown) => new UnexpectedError("パスワードをハッシュにできません", { cause }))

    return passwordHash instanceof ApplicationError ? passwordHash : passwordHash.value
  }

  private async findCompleted(
    props: Props,
    method: SignInMethod,
    payloadFingerprint: string,
  ): Promise<HiredEmployee | ApplicationError | null> {
    const isCompleted = await this.deps.completedRegistration.execute({
      idempotencyKey: props.idempotencyKey,
      payloadFingerprint,
      actorAccountId: props.session.accountId,
      employeeCode: props.action.employeeCode,
      employeeName: props.action.employeeName,
      email: props.email,
      roleKey: props.roleKey,
      provider: method,
      subject: method === "passkey" ? null : this.toSubject(props, method),
    })

    if (isCompleted instanceof ApplicationError) {
      return isCompleted
    }

    return isCompleted
      ? { ...this.toHiredEmployee(props), replayed: true, passkeyEnrollment: null }
      : null
  }

  /** パスワードではメールアドレスを、外部認証では発行者の主体を、サインインの主体にする。 */
  private toSubject(props: Props, method: "password" | "oidc"): string {
    return method === "password" ? props.email.toLowerCase() : props.oidcSubject!
  }

  /** 部署や上長の誤りと、確認した版との食い違いは理由のまま返す。それ以外は原因を隠す。 */
  private toFailure(message: string, cause: CompanyOperationError): ApplicationError {
    if (cause instanceof CompanyConflictError) {
      return new ConflictError(cause.message, cause.code, { cause })
    }

    if (cause instanceof CompanyValidationError) {
      return new ValidationError(cause.message, cause.code, { cause })
    }

    return new UnexpectedError(message, { cause })
  }

  private toHiredEmployee(props: Props) {
    return {
      code: props.action.employeeCode,
      name: props.action.employeeName,
      departmentName: props.action.departmentCode ?? null,
      positionTitle: props.action.positionTitle ?? null,
      email: props.email,
      role: props.roleKey,
    }
  }
}
