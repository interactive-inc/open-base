# 通報と相談の窓口

公益通報とハラスメントの相談、担当者の状態の版と記録、通報の監査、担当者の指定の版、周知の記録を所有する。担当者の在籍とアカウント、承認、要求の主体は合成側がCompanyとSystemの公開操作で確かめて渡し、他のcontextを直接読まない。通報の中身を他のcontextへ渡す操作は持たない。

## 通報者の側

- `whistleblowing_reports` は識別子、受け付けた日、確認の番号のハッシュ、中身だけを持つ。アカウント、主体、セッション、IPアドレス、要求の識別子、時刻の列を持たず、中身の項目はtriggerでも限る。更新と削除はできない。中身は種類と名乗りの区分だけを平文で持ち、ほかは暗号化する（下の「中身の暗号化」）。
- `domain/values/follow-up-code.value` が確認の番号を作り、読み、ハッシュにする。番号は冪等キーから作った鍵で暗号化して `whistleblowing_request_keys` に冪等キーの期限まで残し、同じ冪等キーの再送にだけ返す。冪等キーはハッシュだけを持つ。再送を見分ける中身のハッシュには冪等キーを混ぜ、表を読めても中身を推し当てて確かめられないようにする。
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

## 中身の暗号化

通報の中身、通報者が足した情報、担当者の版の理由、記録の本文、除外の理由は、`lib/crypto/json-sealer` でAES-GCMの封筒（`sealed`）にして持つ。鍵は配備の `WHISTLEBLOWING_CONTENT_KEYS` で、合成側が `interface/ports/whistleblowing-content-sealer` の接続点として通報者と担当者の文脈（`contents`）に渡す。

- 封筒は値ごとに乱数のnonceを持ち、関連データに表、行の識別子、版、鍵の識別子を入れる。別の表や行や版へ写した封筒は開けない。通報は版0、通報者が足した情報は情報の番号、記録は版1に結び付ける。
- 平文で残すのは問い合わせ、制約、triggerが使う項目だけ。通報は種類（受け持つ種類での絞り込み、集計、新しい受付の知らせ）と名乗りの区分（担当者の一覧）。通報の版は状態と終えた事情（状態の変化、集計）。記録は通報、種類、日、訂正する記録（通報者への通知の選び出し、訂正の結び付け、集計）。除外は通報、従業員、根拠、状態（外された通報を除く問い合わせ、取り消しの確かめ）。担当者の指定と周知の記録は通報の中身を含まないので暗号化しない。
- 鍵が無いか形が崩れていれば、受け付け、情報の追加、版と記録と除外の書き込みを `whistleblowing_content_unavailable` で断り、読み取りは平文を返さずに失敗を返す。版、記録、除外を足す前と、通報者に状態を返す前に、通報の中身を今の鍵で開けることを確かめるので、違う鍵のまま既存の通報に書き足すことも断る。新しい受け付けだけは、形の正しい別の鍵と今の鍵を見分けられない。
- 書き込みは最大の識別子の鍵を使い、読み取りは一覧にある古い識別子の鍵も使う。古い鍵で暗号化した行を新しい鍵で暗号化し直す手順はまだ無い。表は更新を拒否するので、暗号化し直すには版を足すか、表を作り直すmigrationが要る。それまでは古い鍵を一覧から外さない。
- 同じ冪等キーの再送の比べ合わせは、保存した封筒を開いて中身で比べる（`saveCatalogRevision` の `same`）。暗号文はnonceで毎回変わるため。

## 指定と周知

- `whistleblowing_designation_revisions` は指定の版。案、取り下げ、承認を受けた指定、本人の受諾、解除の案、解除の案の取り下げ、承認を受けた解除で進み、従業員と受け持つ種類は最初の版から変えない。承認の本文は `domain/whistleblowing-approval` が案を書いた版から作る。
- `whistleblowing_notice_revisions` は周知の記録の版。
- 指定と周知の読み書きはSystemの監査に残す。

## データベースの保護

更新と削除の拒否、版の連番と状態の変化、記録の訂正の結び付きと一度だけ、指定の最初の版と遷移と受諾の固定、同じ従業員の終わっていない指定、周知の取り消しの後の版、監査の行の形は、`0052_whistleblowing.sql` のtriggerとCHECKでも確かめる。除外の最初の版と通報の存在、同じ通報で同じ従業員を外したままの記録が一つだけであること、取り消しの形と本人の申し出の取り消しの拒否は `0054_whistleblowing_exclusions.sql` が確かめる。`0062_sealed_record_content.sql` は通報、通報者が足した情報、通報の版、記録、除外の表を作り直し、平文で残す項目のほかの値と封筒の形をtriggerとCHECKで拒否する。封筒の中の項目（名前と連絡先、件名と本文の長さ、理由の長さ、発令の識別子の数）はデータベースでは確かめられないので、domainとzodのschemaが確かめる。

## 検証

番号、各entity、担当者の判定、件数の伏せ方は `domain` の隣の単体試験、確かめる順序、冪等な再送、同じバッチに並べる文、暗号化できないときと開けないときの拒否は `application` の型付きの偽物で、匿名の受け付けが識別子を残さないこと、番号での確認と上限、指定と受諾と解除の履歴、管理者、権限を持つ人、AI、機械用資格情報の拒否、受け持つ種類と通報の監査は `apps/web/src/routes/compliance.whistleblowing-reports.d1.test.ts`（表に平文が残らないこと、別の行へ写した封筒が開けないこと、鍵が無いか違うときの拒否、鍵を替えた後の読み書きを含む）、除外、件数の集計、新しい受付の知らせは `apps/web/src/routes/compliance.whistleblowing-exclusions.d1.test.ts` でローカルD1に対して確かめる。

## 対象外

- 公益通報に当たるか、違反があったか、懲戒の判断。
- 受け付けと番号での確認の画面。
- 通報者からの添付。Systemの添付は持ち主のアカウントと作った時刻を持つため。
- 期間を過ぎた記録の消去。
