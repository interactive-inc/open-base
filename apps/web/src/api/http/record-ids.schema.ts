import { z } from "zod"

const id = z.uuid().lowercase()

/** 一覧の問い合わせの、記録の識別子の並び。繰り返すと、そのどれかの記録を返す。ほかの記録が指す記録を、一度に読む。 */
export const recordIdsSchema = z.union([id.transform((value) => [value]), z.array(id)])
