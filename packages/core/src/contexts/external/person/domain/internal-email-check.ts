/**
 * 合成側がSystemとCompanyの公開の読み取りから用意する、社内の人のメールアドレスの確かめ。社内の人は、在籍する従業員
 * と、閉じていないアカウントの本人確認の連絡先で決める。渡すメールアドレスは小文字にそろっている。
 */
export type InternalEmailCheck = Readonly<{
  /** 渡したメールアドレスのどれかが社内の人のものか。保存の前に失敗の理由を返すための読み取り。 */
  includesAny: (emails: readonly string[]) => Promise<boolean>
  /** 渡したメールアドレスのどれも社内の人のものでないことを、保存と同じバッチで確かめる文。 */
  requireNone: (emails: readonly string[]) => D1PreparedStatement
}>
