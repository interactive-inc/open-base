import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { ReadOrganizationLifecycleRevision } from "@open-base/core/company/organization/interface/queries/read-organization-lifecycle-revision"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import type { EmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-registration.adapter"
import type { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import type { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import type { FindCompletedEmployeeRegistrationAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-completed-employee-registration.adapter"
import type { InitialAccountProfile } from "@open-base/core/company/profile/interface/operations/initial-account-profile"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
  ValidationError,
} from "@open-base/core/lib/errors"
import type { SystemAccountProvisioning } from "@open-base/core/system/authorization/interface/operations/system-account-provisioning"
import { ReadSystemRoles } from "@open-base/core/system/authorization/interface/queries/read-system-roles"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/system-password.value"
import type { SystemPasskeyEnrollment } from "@open-base/core/system/identity/interface/operations/system-passkey-enrollment"
import { SystemPasswordHasher } from "@open-base/core/system/identity/interface/operations/system-password-hasher"

type Deps = Readonly<{
  completedRegistration: FindCompletedEmployeeRegistrationAdapter
  employees: CompanyEmployeeDirectory
  completion: PersonnelActionCompletionAdapter
  persistence: PersonnelActionPersistenceAdapter
  registration: EmployeeRegistrationAdapter
  profile: InitialAccountProfile
  provisioning: SystemAccountProvisioning
  enrollment: SystemPasskeyEnrollment
}>

type SignInMethod = "password" | "passkey" | "oidc"

type Props = Readonly<{
  session: CompanySessionValue
  action: Readonly<{
    kind: "hire"
    employmentType: "FULL_TIME" | "PART_TIME"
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

    const payloadFingerprint = await new FingerprintPersonnelActionService().fingerprint(
      `prospective:${props.action.employeeCode}`,
      props.action,
      props.expectedCompanyRevision,
    )

    const replay = await this.findCompleted(props, method, payloadFingerprint)

    if (replay !== null) {
      return replay
    }

    const conflict = await this.validateUnused(props)

    if (conflict !== null) {
      return conflict
    }

    const lifecycleRevision = await new ReadOrganizationLifecycleRevision(this.c).execute()

    if (lifecycleRevision instanceof Error) {
      return new UnexpectedError("人事情報を確認できません", { cause: lifecycleRevision })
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
      expectedOrganizationRevision: lifecycleRevision ?? 0,
      expectedPayloadFingerprint: payloadFingerprint,
    })

    if (prepared instanceof CompanyOperationError) {
      const completed = await this.findCompleted(props, method, payloadFingerprint)

      return completed ?? new UnexpectedError("入社発令を準備できません", { cause: prepared })
    }

    const passwordHash = method === "password" ? await this.hashPassword(props) : null

    if (passwordHash instanceof ApplicationError) {
      return passwordHash
    }

    const system = this.deps.provisioning.prepare({
      actorAccountId: props.session.accountId,
      ...(method === "passkey"
        ? { provider: method }
        : { provider: method, subject: this.toSubject(props, method), passwordHash }),
      email: props.email,
      roleId: role.id,
      now: props.now,
    })

    if (system instanceof Error) {
      return new UnexpectedError("System Accountを準備できません", { cause: system })
    }

    const enrollment =
      method === "passkey"
        ? await this.deps.enrollment.prepare({
            accountId: system.accountId,
            identityId: system.identityId,
            reason: "provisioning",
            issuedByAccountId: props.session.accountId,
            now: props.now,
          })
        : null

    if (enrollment instanceof Error) {
      return new UnexpectedError("パスキー招待を準備できません", { cause: enrollment })
    }

    const companyStatements = await this.deps.persistence.prepare({
      ...prepared.persistence,
      prospectiveEmployee: {
        ...prepared.persistence.prospectiveEmployee!,
        email: props.email,
        accountId: system.accountId,
      },
    })

    if (companyStatements instanceof CompanyOperationError) {
      return new UnexpectedError("入社発令を保存用に変換できません", { cause: companyStatements })
    }

    const failure = await this.deps.registration.write([
      system.accountStatement,
      ...companyStatements,
      this.deps.profile.prepare({
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        accountId: system.accountId,
        displayName: props.action.employeeName,
        at: props.now.getTime(),
      }),
      ...system.identityStatements,
      ...(enrollment?.statements ?? []),
    ])

    if (failure !== null) {
      const completed = await this.findCompleted(props, method, payloadFingerprint)

      return completed ?? failure
    }

    return {
      ...this.toHiredEmployee(props),
      replayed: false,
      passkeyEnrollment:
        enrollment === null ? null : { token: enrollment.token, expiresAt: enrollment.expiresAt },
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

  /** 登録者が持つ権限の範囲で割り当てられるロールを返す。 */
  private async readGrantableRole(props: Props) {
    const roles = await new ReadSystemRoles(this.c).execute()

    if (roles instanceof Error) {
      return new UnexpectedError("System Roleを取得できません", { cause: roles })
    }

    const role = roles.find((candidate) => candidate.key === `company:${props.roleKey}`)

    if (role === undefined) {
      return new ValidationError("Roleが見つかりません", "role_unavailable")
    }

    return role.permissionKeys.every((permission) => props.session.hasPermission(permission))
      ? role
      : new ForbiddenError("保持していない権限を含むRoleは割り当てられません", "forbidden")
  }

  /** 従業員コードとメールアドレスが未使用かを確かめる。 */
  private async validateUnused(props: Props): Promise<ApplicationError | null> {
    const found = await Promise.all([
      this.deps.employees.findByCode(props.action.employeeCode),
      this.deps.provisioning.hasRegisteredEmail(props.email),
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

    const hash = await new SystemPasswordHasher(props.passwordPepper).hash(password.toString())

    return hash instanceof Error
      ? new UnexpectedError("パスワードをハッシュにできません", { cause: hash })
      : hash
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
