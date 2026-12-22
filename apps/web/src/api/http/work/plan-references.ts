import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { ReadOpenProject } from "@open-base/core/work/project/interface/queries/read-open-project"
import { RequireOpenProject } from "@open-base/core/work/project/interface/queries/require-open-project"
import type { PlanPhaseReferences } from "@open-base/core/work/plan/application/record-plan-phase"
import type { PlanReportReferences } from "@open-base/core/work/plan/application/record-plan-report"

/**
 * 工程と作業報告の主体。在籍と権限をSystemとCompanyで確かめ、担当者の在籍はCompanyの名簿で今日の状態を確かめる。
 * 案件の状態は案件の公開操作で読み、同じ条件の文を保存と同じバッチに並べるので、読んだ後に締めた案件には書き込まない。
 * 案件の機能が無効なら、前提の機能の検査で工程の機能も無効になる。
 */
export class PlanReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    this.today = c.var.businessDateOf(actor.now.toISOString())
  }
  readonly today: ReturnType<HonoEnv["Variables"]["businessDateOf"]>
  readonly areActiveEmployees = (ids: readonly string[]) =>
    this.c.var.employees.allActiveOn(ids, this.today)
  get plan(): PlanPhaseReferences<D1PreparedStatement> & PlanReportReferences<D1PreparedStatement> {
    return {
      employeeId: this.actor.employeeId,
      today: this.today,
      areActiveEmployees: this.areActiveEmployees,
      isOpenProject: (projectId) =>
        new ReadOpenProject(withRevisionAccess(this.c, this.actor)).execute({ projectId }),
      requireOpenProject: (projectId) => new RequireOpenProject(this.c).execute({ projectId }),
    }
  }
}
