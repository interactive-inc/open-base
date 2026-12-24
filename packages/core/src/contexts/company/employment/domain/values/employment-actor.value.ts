/** 雇用変更の実行に必要な、検証済みの主体と判断だけを受け取る。 */
export type EmploymentActor = Readonly<{
  accountId: string
  canAccessOrganization: (organizationId: string) => boolean
  canChangeWorkforce: (action: "create" | "update" | "delete") => boolean
}>
