/** 払う先の口座の、ある版の中身。承認する人が読む本文にだけ載せ、支払依頼の版には写さない。 */
export type PayeeAccount = Readonly<{
  id: string
  revision: number
  bank_code: string | null
  bank_name: string
  branch_code: string | null
  branch_name: string | null
  type: "ordinary" | "checking" | "savings" | "other"
  number: string
  holder_name: string
  /** 名義の読み。分からなければ null。 */
  holder_name_kana: string | null
}>
