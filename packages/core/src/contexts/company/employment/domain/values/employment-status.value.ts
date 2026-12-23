/** ある日の雇用の状態。`PRE_HIRE` は雇用の開始前で、記録には残さず雇用期間の有無から決まる。 */
export type EmploymentStatus = "PRE_HIRE" | "ACTIVE" | "ON_LEAVE" | "TERMINATED"
