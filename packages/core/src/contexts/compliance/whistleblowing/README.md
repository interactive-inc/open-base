# 通報と相談の窓口

公益通報とハラスメントの相談、担当者の状態の版と記録、通報の監査、担当者の指定の版、周知の記録を所有する。担当者の在籍とアカウント、承認、要求の主体は合成側がCompanyとSystemの公開操作で確かめて渡し、他のcontextを直接読まない。通報の中身を他のcontextへ渡す操作は持たない。

## 通報者の側

- `whistleblowing_reports` は識別子、受け付けた日、確認の番号のハッシュ、中身だけを持つ。アカウント、主体、セッション、IPアドレス、要求の識別子、時刻の列を持たず、中身の項目はtriggerでも限る。更新と削除はできない。
- `domain/values/follow-up-code.value` が確認の番号を作り、読み、ハッシュにする。番号は冪等キーから作った鍵で暗号化して `whistleblowing_request_keys` に冪等キーの期限まで残し、同じ冪等キーの再送にだけ返す。冪等キーはハッシュだけを持つ。
- `whistleblowing_reporter_messages` は通報者が番号で足した情報を、受け付けた日と番号だけで追記する。
- `infrastructure/adapters/whistleblowing-follow-up-limit.adapter` は誤った番号を時刻だけで数え、配備全体で一つの上限を当てる。
- 通報者の要求の文脈（`WhistleblowingPublicContext`）はデータベースだけを持つ。

## 担当者の側

- `domain/policies/resolve-whistleblowing-handler.policy` が担当者かを決める。人の本人で、機械用資格情報でなく、在籍し、受諾して解除していない指定を持つことだけを見て、権限の一覧を受け取らない。
- 担当者の文脈（`WhistleblowingHandlerContext`）は、資格と指定を確かめる文、受け持つ種類、通報の監査の一行を作る関数を持つ。読み取りは監査の一行を残してから返し、書き込みは同じバッチで残す。
- `whistleblowing_report_revisions` は状態の版、`whistleblowing_entries` は調査の経過、是正の措置、通報者への通知を追記する。訂正は同じ通報の同じ種類の記録を一度だけ指す。
- `whistleblowing_exclusion_revisions` は通報ごとに担当者を外す記録の版で、`domain/entities/whistleblowing-exclusion.entity` が根拠（本人の申し出かほかの担当者の記録か）と取り消しを決める。本人の申し出と、外された本人による取り消しは拒否する。`infrastructure/adapters/whistleblowing-exclusion-read.adapter` の `excludedReportIds` が外された通報を選び、担当者の一覧、中身、監査、集計、知らせのどれもこれで除く。通報を指す要求では、合成側が外されていないかを読み、同じバッチの文でも確かめる。
- `domain/policies/suppress-whistleblowing-summary.policy` が年度の区切り、件数を伏せる下限の設定、伏せ方を決め、`infrastructure/adapters/whistleblowing-summary.adapter` が受け付けた年度ごとに今の状態で数える。
- `infrastructure/adapters/whistleblowing-intake-notice.adapter` は新しい受付の知らせのために、通報者の受け付けか情報の追加があった日だけを返し、通報の識別子を返さない。知らせを送るのは合成側の定期起動。
- `whistleblowing_access_events` は担当者の読み書きと拒否、通報者の受け付けと確認を、識別子と版だけで残す。通報者の行は日だけを持つことをCHECKで確かめる。Systemの監査とは別の表で、読めるのは担当者だけ。

## 指定と周知

- `whistleblowing_designation_revisions` は指定の版。案、取り下げ、承認を受けた指定、本人の受諾、解除の案、解除の案の取り下げ、承認を受けた解除で進み、従業員と受け持つ種類は最初の版から変えない。承認の本文は `domain/whistleblowing-approval` が案を書いた版から作る。
- `whistleblowing_notice_revisions` は周知の記録の版。
- 指定と周知の読み書きはSystemの監査に残す。

## データベースの保護

通報の中身の項目、更新と削除の拒否、版の連番と状態の変化、記録の訂正の結び付きと一度だけ、指定の最初の版と遷移と受諾の固定、同じ従業員の終わっていない指定、周知の取り消しの後の版、監査の行の形は、`0052_whistleblowing.sql` のtriggerとCHECKでも確かめる。除外の最初の版と通報の存在、同じ通報で同じ従業員を外したままの記録が一つだけであること、取り消しの形と本人の申し出の取り消しの拒否は `0054_whistleblowing_exclusions.sql` が確かめる。

## 検証

番号、各entity、担当者の判定、件数の伏せ方は `domain` の隣の単体試験、確かめる順序、冪等な再送、同じバッチに並べる文は `application` の型付きの偽物で、匿名の受け付けが識別子を残さないこと、番号での確認と上限、指定と受諾と解除の履歴、管理者、権限を持つ人、AI、機械用資格情報の拒否、受け持つ種類と通報の監査は `apps/web/src/routes/compliance.whistleblowing-reports.d1.test.ts`、除外、件数の集計、新しい受付の知らせは `apps/web/src/routes/compliance.whistleblowing-exclusions.d1.test.ts` でローカルD1に対して確かめる。

## 対象外

- 公益通報に当たるか、違反があったか、懲戒の判断。
- 受け付けと番号での確認の画面。
- 通報者からの添付。Systemの添付は持ち主のアカウントと作った時刻を持つため。
- 期間を過ぎた記録の消去。
