import type { Context } from "@open-base/core/lib/database/execution-context"
import { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  employeeId: string
  date: string
}>

/** 従業員がその日に、安全運転管理者か副安全運転管理者に選任されているか。取り消した選任と解任の後は false。 */
export class IsDrivingManager {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      DrivingManagerRepository.activeOn(props.employeeId, props.date),
    )
  }
}
