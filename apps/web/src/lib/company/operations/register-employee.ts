import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-completion.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-persistence.adapter"
import { InitialAccountProfileStatementAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/initial-account-profile-statement.adapter"
import { SystemAccountProvisioningAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/identity/system-account-provisioning.adapter"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-passkey-enrollment.adapter"
import { readSignInMethod } from "@/api/http/auth/sign-in-method"
import { hashSystemPassword } from "@/lib/system/operations/hash-system-password"
import { SystemPasswordValue } from "@open-base/core/system/identity/domain/values/auth/system-password.value"
import { findCompanyRegisteredEmployeeByOperation } from "@/lib/company/operations/find-company-registered-employee-by-operation"
import {
  OpenCompanyEmployeeDirectory,
  type CompanyEmployeeDirectory,
} from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { readCompanyOrganizationLifecycleRevision } from "@/lib/company/operations/read-company-organization-lifecycle-revision"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Bindings, Variables } from "@/bindings"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
  ValidationError,
} from "@open-base/core/lib/errors"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { hasSystemRegisteredEmail } from "@/lib/system/operations/has-system-registered-email"
import { readSystemAccountRegistration } from "@/lib/system/operations/read-system-account-registration"
import { openSystemRoleCatalog } from "@/lib/system/operations/open-system-role-catalog"
import { isCompanyWriteAbortedByGuard as isAbortedByGuard } from "@/lib/company/operations/is-company-write-aborted-by-guard"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

/**
 * 登録時に既定で割り当てるrole key。このroleは全従業員が持つ基準の権限集合なので、
 * 割り当てにemployee:assign_roleを要求しない。
 */
const BASELINE_REGISTRATION_ROLE_KEY = "member"

type Deps = Readonly<{
  employees: CompanyEmployeeDirectory
  completion: PersonnelActionCompletionAdapter
  persistence: PersonnelActionPersistenceAdapter
  profile: InitialAccountProfileStatementAdapter
  provisioning: SystemAccountProvisioningAdapter
  enrollment: SystemPasskeyEnrollmentAdapter
}>

/**
 * Company採用、System Account、選択したIdentity、Role、両者のlinkを一つのD1 batchで作る。
 * パスキー方式では登録用の招待も同時に作る。
 */
export class RegisterEmployee {
  static create(
    context: Context & {
      readonly var: Pick<Variables, "session">
      readonly env: Pick<Bindings, "PEPPER_SECRET" | "SIGN_IN_METHOD">
    },
    now: Date,
  ) {
    const execution = {
      env: { ...context.env, NOW: now.toISOString() },
      var: { ...context.var, now: () => now },
    }
    const employees = new OpenCompanyEmployeeDirectory(execution)
    const completion = new PersonnelActionCompletionAdapter(execution)
    const persistence = new PersonnelActionPersistenceAdapter(execution)
    const profile = new InitialAccountProfileStatementAdapter(context)
    const provisioning = new SystemAccountProvisioningAdapter(context)
    const enrollment = new SystemPasskeyEnrollmentAdapter(context)
    return new RegisterEmployee(context, {
      employees,
      completion,
      persistence,
      profile,
      provisioning,
      enrollment,
    })
  }

  constructor(
    private readonly c: Context & {
      readonly var: Pick<Variables, "session">
      readonly env: Pick<Bindings, "PEPPER_SECRET" | "SIGN_IN_METHOD">
    },
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(input: {
    action: Extract<PersonnelActionInput, { kind: "hire" }>
    expectedCompanyRevision?: number
    email: string
    password?: string
    oidcSubject?: string
    roleKey: "member" | "manager" | "hr" | "root"
    idempotencyKey: string
    now: Date
  }): Promise<
    | {
        code: string
        name: string
        departmentName: string | null
        positionTitle: string | null
        email: string
        role: "member" | "manager" | "hr" | "root"
        replayed: boolean
        /** 再送では招待を返さない。必要なら招待を発行し直す。 */
        passkeyEnrollment: { token: string; expiresAt: Date } | null
      }
    | ApplicationError
  > {
    const session = this.c.var.session
    if (session === null) return new ForbiddenError("認証が必要です", "forbidden")
    if (
      !session.hasPermission("employee:create") ||
      !session.hasPermission("employee:lifecycle:apply") ||
      !session.hasPermission("account:manage") ||
      !session.hasPermission("iam:write")
    ) {
      return new ForbiddenError(
        "従業員、入社発令、System Accountを作成する権限が必要です",
        "forbidden",
      )
    }
    if (
      input.roleKey !== BASELINE_REGISTRATION_ROLE_KEY &&
      !session.hasPermission("employee:assign_role")
    ) {
      return new ForbiddenError("このRoleを割り当てる権限がありません", "forbidden")
    }
    const method = readSignInMethod(this.c.env)
    if (method === null)
      return new ValidationError("認証方式の設定が不正です", "invalid_sign_in_method")
    if (method === "oidc" && !input.oidcSubject?.trim())
      return new ValidationError("外部認証の主体が必要です", "identity_subject_required")
    if (method !== "password" && input.password !== undefined)
      return new ValidationError("この方式ではパスワードを使いません", "unexpected_password")
    if (method !== "oidc" && input.oidcSubject !== undefined)
      return new ValidationError("この方式では外部認証の主体を使いません", "unexpected_subject")
    const roles = await openSystemRoleCatalog(this.c).findMany()
    if (roles instanceof Error) {
      return new UnexpectedError("System Roleを取得できません", { cause: roles })
    }
    const role = roles.find((candidate) => candidate.key === `company:${input.roleKey}`)
    if (role === undefined) return new ValidationError("Roleが見つかりません", "role_not_found")
    if (!role.permissionKeys.every((permission) => session.hasPermission(permission))) {
      return new ForbiddenError("保持していない権限を含むRoleは割り当てられません", "forbidden")
    }
    const payloadFingerprint = await new FingerprintPersonnelActionService().fingerprint(
      `prospective:${input.action.employeeCode}`,
      input.action,
      input.expectedCompanyRevision,
    )
    const registrationReplayInput = {
      idempotencyKey: input.idempotencyKey,
      payloadFingerprint,
      actorAccountId: session.accountId,
      employeeCode: input.action.employeeCode,
      employeeName: input.action.employeeName,
      email: input.email,
      roleKey: input.roleKey,
      provider: method,
      subject:
        method === "passkey"
          ? null
          : method === "password"
            ? input.email.toLowerCase()
            : input.oidcSubject!,
      departmentName: input.action.departmentCode ?? null,
      positionTitle: input.action.positionTitle ?? null,
    } as const
    const replay = await this.findCompletedRegistration(registrationReplayInput)
    if (replay instanceof ApplicationError) return replay
    if (replay !== null) return replay
    const [existingEmployee, existingIdentity] = await Promise.all([
      this.deps.employees.findByCode(input.action.employeeCode),
      hasSystemRegisteredEmail(this.c, input.email),
    ])
    if (existingEmployee instanceof Error) {
      return new UnexpectedError("従業員コードを検査できません", { cause: existingEmployee })
    }
    if (existingEmployee !== null) {
      return new ConflictError("employee code already exists", "employee_code_conflict")
    }
    if (existingIdentity instanceof Error) {
      return new UnexpectedError("メールの登録状態を確認できません", { cause: existingIdentity })
    }
    if (existingIdentity) {
      return new ConflictError("email already exists", "email_conflict")
    }
    const lifecycleRevision = await readCompanyOrganizationLifecycleRevision({
      database: this.c.env.DB,
    })
    if (lifecycleRevision instanceof Error)
      return new UnexpectedError("人事情報を確認できません", { cause: lifecycleRevision })
    const organizationRevision = lifecycleRevision ?? 0
    const prepared = await this.deps.completion.prepare({
      session,
      employeeId: null,
      input: input.action,
      sourceApplicationId: null,
      idempotencyKey: input.idempotencyKey,
      requestedByEmployeeId: session.employeeId,
      expectedCompanyRevision: input.expectedCompanyRevision,
      expectedEmployeeRevision: 0,
      expectedOrganizationRevision: organizationRevision,
      expectedPayloadFingerprint: payloadFingerprint,
    })
    if (prepared instanceof CompanyOperationError) {
      const completed = await this.findCompletedRegistration(registrationReplayInput)
      if (completed !== null) return completed
      return new UnexpectedError("入社発令を準備できません", { cause: prepared })
    }
    let passwordHash: string | null = null
    if (method === "password") {
      const password = SystemPasswordValue.create(input.password ?? "")
      if (!(password instanceof SystemPasswordValue))
        return new ValidationError("パスワードの形式が不正です", "invalid_password")
      const pepper = this.c.env.PEPPER_SECRET
      if (pepper === undefined || pepper.length < 16)
        return new UnexpectedError("パスワード認証の設定がありません")
      passwordHash = await hashSystemPassword(password.toString(), pepper)
    }
    const identity =
      method === "passkey"
        ? ({ provider: method } as const)
        : {
            provider: method,
            subject: method === "password" ? input.email.toLowerCase() : input.oidcSubject!,
            passwordHash,
          }
    const system = this.deps.provisioning.prepare({
      actorAccountId: session.accountId,
      ...identity,
      email: input.email,
      roleId: role.id,
      now: input.now,
    })
    if (system instanceof Error) {
      return new UnexpectedError("System Accountを準備できません", { cause: system })
    }
    let enrollment = null
    if (method === "passkey") {
      enrollment = await this.deps.enrollment.prepare({
        accountId: system.accountId,
        identityId: system.identityId,
        reason: "provisioning",
        issuedByAccountId: session.accountId,
        now: input.now,
      })
    }
    if (enrollment instanceof Error) {
      return new UnexpectedError("パスキー招待を準備できません", { cause: enrollment })
    }
    const persistence = {
      ...prepared.persistence,
      prospectiveEmployee: {
        ...prepared.persistence.prospectiveEmployee!,
        email: input.email,
        accountId: system.accountId,
      },
    }
    const companyStatements = await this.deps.persistence.prepare(persistence)
    if (companyStatements instanceof CompanyOperationError) {
      return new UnexpectedError("入社発令を保存用に変換できません", {
        cause: companyStatements,
      })
    }
    try {
      const executions = await this.c.env.DB.batch([
        system.accountStatement,
        ...companyStatements,
        this.deps.profile.prepare({
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          accountId: system.accountId,
          displayName: input.action.employeeName,
          at: input.now.getTime(),
        }),
        ...system.identityStatements,
        ...(enrollment?.statements ?? []),
      ])
      if (executions.some((execution) => !execution.success)) {
        return new UnexpectedError("従業員登録transactionが完了しませんでした")
      }
    } catch (cause) {
      const completed = await this.findCompletedRegistration(registrationReplayInput)
      if (completed !== null) return completed
      if (isAbortedByGuard(cause)) {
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
    return {
      code: input.action.employeeCode,
      name: input.action.employeeName,
      departmentName: input.action.departmentCode ?? null,
      positionTitle: input.action.positionTitle ?? null,
      email: input.email,
      role: input.roleKey,
      replayed: false,
      passkeyEnrollment:
        enrollment === null ? null : { token: enrollment.token, expiresAt: enrollment.expiresAt },
    }
  }

  private async findCompletedRegistration(input: {
    idempotencyKey: string
    payloadFingerprint: string
    actorAccountId: string
    employeeCode: string
    employeeName: string
    email: string
    roleKey: "member" | "manager" | "hr" | "root"
    provider: "password" | "passkey" | "oidc"
    subject: string | null
    departmentName: string | null
    positionTitle: string | null
  }): Promise<
    | {
        code: string
        name: string
        departmentName: string | null
        positionTitle: string | null
        email: string
        role: "member" | "manager" | "hr" | "root"
        replayed: boolean
        passkeyEnrollment: null
      }
    | ApplicationError
    | null
  > {
    try {
      const registered = await findCompanyRegisteredEmployeeByOperation(
        this.c,
        input.idempotencyKey,
      )
      if (registered instanceof Error) throw registered
      if (registered === null) return null
      // 再送は登録内容だけで同じ要求かを判断する。招待tokenは再送の応答に含めない。
      const credential = await readSystemAccountRegistration(this.c, {
        accountId: registered.accountId,
        roleKey: `company:${input.roleKey}`,
        provider: input.provider,
        subject: input.subject,
      })
      if (credential instanceof Error) throw credential
      if (credential.email === null) {
        return new UnexpectedError("完了済み従業員登録のSystem資格情報が見つかりません")
      }
      const matches =
        registered.kind === "hire" &&
        registered.payloadFingerprint === input.payloadFingerprint &&
        registered.recordedByAccountId === input.actorAccountId &&
        registered.employeeCode === input.employeeCode &&
        registered.officialName === input.employeeName &&
        credential.email.toLocaleLowerCase("en-US") === input.email.toLocaleLowerCase("en-US") &&
        credential.hasExpectedRole
      if (!matches) {
        return new ConflictError(
          "Idempotency-Key is already used by another employee registration",
          "idempotency_conflict",
        )
      }
      return {
        code: input.employeeCode,
        name: input.employeeName,
        departmentName: input.departmentName,
        positionTitle: input.positionTitle,
        email: input.email,
        role: input.roleKey,
        replayed: true,
        passkeyEnrollment: null,
      }
    } catch (cause) {
      return new UnexpectedError("完了済み従業員登録を検証できません", { cause })
    }
  }
}
