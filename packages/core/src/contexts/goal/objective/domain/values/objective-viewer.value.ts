/** 目標を読む人。主務の組織は合成側が Company の名簿で今日の所属から読む。 */
export type ObjectiveViewer = Readonly<{
  employeeId: string
  /** 今日の主務の組織。所属が無ければ null。 */
  organizationUnitId: string | null
}>
