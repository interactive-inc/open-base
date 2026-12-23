import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/** 担当者が足す通報の一つの版。識別子は通報の識別子で、終了のときだけ終えた事情を送る。 */
export const whistleblowingReportRevisionInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    status: z.enum(["investigating", "closed"]),
    outcome: z.enum(["corrected", "no_violation_found", "not_investigated", "other"]).nullable(),
    reason: text(3000),
  })
  .refine((value) => (value.status === "closed") === (value.outcome !== null), {
    message: "outcome only when closed",
    path: ["outcome"],
  })
