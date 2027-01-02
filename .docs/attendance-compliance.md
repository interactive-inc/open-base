# 勤怠の記録と法令の照合

2027年1月2日確認。対象は main の `62fa71f28`。日本国内の一般的な勤務を想定する。[全体の調査方法と優先度](readiness-review.md)も参照。

この文書は調査時点の記録。修正後の動作と試験は[実装と検品の記録](implementation-review.md)、現在の設定は[出退勤](features/attendance/attendance-shifts.md)、[勤務予定と残業申請](features/attendance/attendance-schedules.md)、[休暇](features/attendance/leave.md)を参照。

通常の打刻と訂正の履歴には、労働時間を確かめる材料が揃う。退勤漏れの翌朝、長時間労働の本人通知、年休管理簿、退職をまたぐ訂正には、別の記録や運用が必要になる。以下の受入条件は改善案であり、全事業場に同じソフトウェアの機能を義務付けるものではない。

## 客観的な始業・終業の記録

- 確認できた点　[本人と在籍の検査](../packages/core/src/contexts/company/organization/interface/queries/employed-actor-authorization.ts#L25)、[サーバー時刻](../apps/web/src/routes/attendance.shifts.ts#L50)、[休憩を控除する計算](../packages/core/src/contexts/attendance/shift/domain/values/shift-timeline.value.ts#L39)、[訂正前の値と申請本文](../packages/core/src/contexts/attendance/shift/domain/entities/shift.entity.ts#L95)、[承認の照合](../packages/core/src/contexts/attendance/shift/application/record-shift.ts#L72)、[追記のみの保存と重複防止](../packages/core/migrations/0022_attendance.sql#L15)がある。通常の打刻時刻を本人が自由入力することはできない。休憩を自動で追加して実働を減らす処理もない。
- 法令・指針　実際に指揮命令下にあった時間を把握する。原則は現認または客観的な記録。自己申告に頼る場合、既にある入退場記録やPC利用時間との著しい差を調査し、必要に応じて補正する。記録手段として特定の端末やGPSが一律に必要という意味ではない。安衛法の把握は管理監督者にも及び、高度プロフェッショナル制度には別の管理がある。[厚労省の労働時間把握Q&A](https://www.check-roudou.mhlw.go.jp/qa/roudousya/roudoujikan/q5.html)・[改正法の解釈、問11など](https://www.mhlw.go.jp/web/t_doc?dataId=00tc3843&dataType=1&pageNo=1)
- 残る点　サーバー時刻で証明できるのは操作が届いた時点。勤務前の準備・持ち帰り・休憩中の対応・通信障害・自動操作と実態のずれは別途確認する。導入先は確認者、比較資料、相違の理由、是正結果、未処理期限を決める。基盤では人の判断に渡す元の勤務版と照合結果を保持し、実績記録を残業の事前承認に従属させない。
- 端数　[実働計算](../packages/core/src/contexts/attendance/shift/domain/values/shift-duration.value.ts#L13)と[月計](../packages/core/src/contexts/attendance/shift/interface/queries/read-shift-month-totals.ts#L61)はミリ秒を保つ。導入先で日々の端数を一律に切り捨て、その分の賃金を払わない扱いはできない。月の時間外・休日・深夜それぞれの合計に認められる端数処理を、毎日の打刻に適用しない。毎日7分の残業が20日あれば、月計へ140分が渡ることを確かめる。[福島労働局の端数処理の例](https://jsite.mhlw.go.jp/fukushima-roudoukyoku/content/contents/002802554.pdf#page=1)

## 打刻と集計の再現条件

### 前日の退勤漏れ

前日の退勤を忘れると、翌朝の出勤は HTTP 409 で拒否された。前日分の訂正申請には 200 が返ったが、承認待ちの間は翌日の出勤も前日分の退勤も 409 だった。[重複検査](../packages/core/migrations/0022_attendance.sql#L90)と[申請中の遷移](../packages/core/src/contexts/attendance/shift/domain/entities/shift.entity.ts#L134)が重なる。

受入例　二重勤務の確定を禁じたまま、当日の打刻と再送鍵を保留記録に残す。承認・却下・取消のどれでも最初の時刻を失わない。

### 勤務予定があり、出退勤の打刻が両方ない場合

[勤務の月計](../packages/core/src/contexts/attendance/shift/interface/queries/read-shift-month-totals.ts#L54)は、打刻漏れの申請や前日以前の未退勤を数える。予定だけで打刻も申請もない日は `missing_count` に含まれない。同じ月にその人の有効な勤務も[申請中・承認済みの残業](../packages/core/src/contexts/attendance/schedule/interface/queries/read-overtime-month-totals.ts#L54)もないと、[月別一覧](../apps/web/src/routes/attendance.totals.ts#L52)にその人の行自体が出ない。

受入例　在籍者の一覧に勤務予定・休暇・実績を突き合わせ、休日、欠勤、要確認を区別する。無記録を勤務ゼロと確定しない。

### 締めた勤務の訂正申請中

締めた6時間を5時間に訂正申請した。旧実働6時間を保つのは正しい。未締め0・打刻漏れ0のままで、[集計項目](../apps/web/src/routes/attendance.totals.ts#L52)から訂正待ちが分からない。

受入例　締め、訂正、取消それぞれの未処理数と根拠版を出す。反映済みの月を訂正したら差分と再確認の要否を残す。

### 月別一覧の取得中に先頭行を取り消す場合

2月、1月を1件ずつ読む。2月の唯一の残業申請を取り消した後、[offset 1](../apps/web/src/routes/attendance.totals.ts#L73)は空。先頭から取り直すと1月はある。

受入例　対象月・従業員IDの続きから読むか、全ページを同じ集計時点で固定する。全件取得と分割取得が一致する。

### 勤務と残業の集計の間に記録が変わる場合

[異なるDB読み取り](../apps/web/src/routes/attendance.totals.ts#L44)のため両方が空に見える可能性。ここは静的な競合仮説。開示記録も[版0](../apps/web/src/routes/attendance.totals.ts#L86)で、再集計条件を復元しづらい。

受入例　ひとまとまりで読み取るか版変化を検知してやり直す。集計時点と採用した実績・申請版を保持する。

### 移行元の従業員IDがUUID形式でない

[会社台帳](features/company/workforce.md#L73)は許可。[絞り込み](../apps/web/src/api/http/attendance/attendance-records-query.ts#L14)と[付与](../apps/web/src/api/http/attendance/leave-grant-input.ts#L9)は入力を拒否し、[勤務の再読](../packages/core/src/contexts/attendance/shift/infrastructure/repositories/shift.repository.ts#L137)もUUID必須。初回だけ保存できて退勤不能となる可能性はコード上の指摘で、実際の移行データでは未確認。

受入例　移行前に全員のIDを検査し、同一形式で一連の操作を完了させる。対応できない形式は初版保存前に検出する。

追加で、勤務・残業で扱える日時と[集計の受付年月](../apps/web/src/routes/attendance.totals.ts#L12)が一致しない。通常の日本国内勤務での影響は小さいため、対応範囲の統一は後順位とする。

## 時間外労働の集計と本人通知

暦日数が28日の1か月に24日勤務し、各日の実働が10時間、最終勤務日のみ10時間1分だった例。各日1時間の休憩を別に打刻し、残業申請はない。総実働は240時間1分。月計の [over_ms](../packages/core/src/contexts/attendance/shift/interface/queries/read-shift-month-totals.ts#L61) は日8時間超の合計で48時間1分。[承認済みの時間](../packages/core/src/contexts/attendance/schedule/interface/queries/read-overtime-month-totals.ts#L45) は0。一般の安衛法上の算定例では、総実働から28日÷7×40時間を引き、80時間1分となる。最初の2つだけを見ると本人通知の対象を取りこぼす。[厚労省の算定式](https://www.mhlw.go.jp/web/t_doc?dataId=00tb3028&dataType=1&pageNo=1)・[兵庫労働局の計算例](https://jsite.mhlw.go.jp/hyogo-roudoukyoku/content/contents/002745328.pdf#page=2)

- 健康管理　一般則では毎月1回以上、一定期日に算定し、月80時間を超えれば速やかに時間数を本人に知らせる。[労働安全衛生法13条](https://www.mhlw.go.jp/web/t_doc?dataId=74001000&dataType=0&pageNo=1)に基づき産業医を選任した事業者は、算定後速やかに該当者の氏名と超過時間の情報を産業医に提供する。[安衛則14条の2](https://www.mhlw.go.jp/web/t_doc?dataId=74003000&dataType=0&pageNo=1)
- 面接指導については疲労の蓄積や本人の申出等を別途扱う。研究開発業務等は別要件を確認する。[労働安全衛生規則52条の2等](https://www.mhlw.go.jp/web/t_doc?dataId=74003000&dataType=0&pageNo=2)・[厚労省の面接指導Q&A](https://www.startup-roudou.mhlw.go.jp/qa/zigyonushi/roudoujikan/q5.html)
- 実装の空白　[一般の通知機能](features/system/notifications-and-integrations.md#L71)と[面接記録上の任意の通知日](../packages/core/src/contexts/safety/health/domain/values/health-record.value.ts#L118)はある。面接を申し出なかった人を含めて対象者を算出し、本人へ時間数を通知し、未達と訂正を管理する一連の標準処理は確認できない。実施主体を明記し、対象期間・算定根拠版・対象者・通知内容・実施日・失敗後の処置を残す。80時間ちょうどと1分超、締め日が20日、後日訂正、休職者、再送を試す。メール配信を義務とはみなさない。
- 面接の根拠　[照会](../packages/core/src/contexts/attendance/shift/interface/queries/are-shifts-of-employee.ts#L19)が確認するのは勤務IDと本人の一致。[既存の試験](../apps/web/src/routes/safety.health.d1.test.ts#L225)は、新規出勤を過去の3月の面接根拠として受理する。実績が未確定・取消済み・期間外なら区別し、後日の訂正でも当時の版を引けるようにする。
- 36協定　原則、法定時間外は月45時間・年360時間。一般の特別条項でも時間外年720時間以内、月45時間超は年6か月以内。休日労働を含む単月100時間未満と連続2〜6か月の各平均80時間以内は別に検査する。業務・制度の例外と協定独自の低い上限を確認する。通常の週40時間制で法定休日が別にあり、同じ週に6日×8時間働けば、日超過ゼロでも週の超過は8時間。[厚労省の上限解説](https://www.startup-roudou.mhlw.go.jp/36_pact.html)
- 休憩・休日・夜間　原則、実働6時間超は途中に45分以上、8時間超は60分以上。自由に使えたかも確認する。休日は週1日または4週4日制等の要件を確認し、法定休日と会社休日、22時〜翌5時の深夜を区別する。日跨ぎは[出勤日の勤務として記録](features/attendance/attendance-shifts.md#L46)されるため、給与等へ渡す側は休日・深夜の境界を別に扱う。実働6時間、6時間1分、8時間、8時間1分、月末夜勤で試す。未取得の休憩を後から一律控除しない。[厚労省の労働時間・休憩・休日](https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudouseisaku/chushoukigyou/joken_kankyou_rule.html)・[労基法32〜37条](https://www.mhlw.go.jp/web/t_doc?dataId=73022000&dataType=0)
- 個別条件　[協定や周知の版](features/governance/regulations.md#L73)は記録できる。[勤務予定](features/attendance/attendance-schedules.md#L52)には、事業場・適用者別の協定との照合や育児等の制限の申出がない。対象者について期間と制限種別だけを勤務管理に渡し、詳細な家庭事情を残業理由欄で共有しない。[厚労省の育児に伴う時間外労働制限](https://www.mhlw.go.jp/seisakunitsuite/bunya/koyou_roudou/koyoukintou/ryouritsu/ikuji/overtimework/)

## 年休の記録と残高

[付与日・期限・繰越上限の登録](../packages/core/src/contexts/attendance/leave/domain/entities/leave-grant.entity.ts#L81)があり、届出に裁量的な承認を求めない。本人の[休暇明細](../packages/core/src/contexts/attendance/leave/infrastructure/repositories/leave.repository.ts#L44)と権限者が見る[付与残高](../apps/web/src/routes/attendance.leave.grants.ts#L29)は分かれている。申告理由を全社に見せずに、管理簿の必要項目だけを照会する経路が要る。

- 初回付与は原則、雇入れから6か月の継続勤務と全労働日の8割以上の出勤で10日。短時間勤務等の比例付与もある。例えば所定週4日なら、同じ出勤率要件を満たし週所定29時間で初回7日、30時間なら10日になる。導入先は、出勤したとみなす期間も含めた出勤率、週所定時間・日数、勤続期間と付与結果を突き合わせる。現行の[付与登録の範囲](features/attendance/leave.md#L68)に自動判定は含まれない。[労基法39条](https://www.mhlw.go.jp/web/t_doc?dataId=73022000&dataType=0)・[労基則24条の3](https://www.mhlw.go.jp/web/t_doc?dataId=73023000&dataType=0)
- 管理簿には労働者ごとに基準日、取得時季、日数を残す。対象期間中と満了後に保存する。保存期間は対象期間の満了後、本則5年、経過措置で当分の間3年。当該記録に係る賃金の支払期日が満了日より遅い場合は、支払期日から数える。[労基則56条2項・3項](https://www.mhlw.go.jp/web/t_doc?dataId=73023000&dataType=0&pageNo=2)
- 法定付与が年10日以上の人について、通常は基準日から1年以内に5日を確保する。繰越込みの残高で対象判定せず、本人取得・計画付与・使用者指定の重複を除く。半日は0.5日、時間単位は5日の計算から除く。分割・前倒し付与では基準日と対象期間を個別に照合する。[管理簿の記載事項](https://www.check-roudou.mhlw.go.jp/qa/roudousya/yukyu/q5.html)・[年休取得の解説](https://www.mhlw.go.jp/content/001140963.pdf)・[半日と時間単位の扱い](https://www.startup-roudou.mhlw.go.jp/qa/zigyonushi/yukyu/q11.html)
- [残高の試験](../apps/web/src/routes/attendance.leave.grants.d1.test.ts#L90)は年休10日のうち1日を使い、翌年に5日だけ繰り越して4日を失効させる。法定年休の権利は原則付与から2年あり、この設定例をそのまま法定分の規程に使えない。時間単位の法定年休は労使協定で年5日分まで、分単位は不可。汎用の0.5時間入力と法定分の消化を区別し、日・時間を共通の権利から差し引く。会社独自の上乗せ分とは別枠にする。[厚労省の繰越Q&A](https://www.startup-roudou.mhlw.go.jp/qa/zigyonushi/yukyu/q6.html)・[時間単位年休の条件](https://www.mhlw.go.jp/content/11200000/001770211.pdf#page=26)
- [取得量の記録](../packages/core/src/contexts/attendance/leave/application/record-leave.ts#L74)では消化元のない取得を許す。10日付与後、消化元を指定しない取得で残高10日のまま、別の1日の取得で消化量を5日にすると残高5日になる。汎用台帳の仕様上は入力者が確認する設計。法定管理に使うなら、未照合の取得を一覧に出し、所定労働日・取得日・量と照合するまで達成としない。
- [残高の読取競合](../packages/core/src/contexts/attendance/leave/infrastructure/repositories/leave-grant.repository.ts#L55)。付与Aで1日使用した状態で照会を始め、付与Bを追加して消化をBへ訂正する。既読のAの版しか確認しないため、一時的に使用0日と見える。付与の集合と消化を同じ時点で読み、1日または再照会要求を返す。永続データの消失とは区別する。
- [退職の発効](features/company/personnel.md#L66)と[取得可能な時刻](../packages/core/src/contexts/attendance/leave/domain/entities/leave.entity.ts#L78)。最後の終日休暇を翌日0時までとすると、終了直前の取得記録は409、翌日0時には在籍条件を満たさず401となった。退職前に申出を固定し、満了後は権限を限定した担当者が根拠を添えて確定・訂正できるようにする。退職者のログイン権限を延ばさない。

## 保存と監督時の提示

- 労基法上の出勤簿などは本則5年、経過措置で当分の間3年。賃金等の重要書類は完結日と関係する賃金の支払期日のうち遅い方から数える。安衛則上の労働時間の状況の記録は3年保存する措置が必要。複数の保存根拠を同じ起算日で処理しない。[労基法109条・143条](https://www.mhlw.go.jp/web/t_doc?dataId=73022000&dataType=0)・[労基則56条](https://www.mhlw.go.jp/web/t_doc?dataId=73023000&dataType=0&pageNo=2)・[安衛則52条の7の3](https://www.mhlw.go.jp/web/t_doc?dataId=74003000&dataType=0&pageNo=3)
- [勤務の版の更新と削除を拒否する仕組み](../packages/core/migrations/0022_attendance.sql#L19)はある。実際の保存期間を保証するには、導入先が保管先と鍵、復旧の手順、担当者を決める。退職者を含む過去期間を指定し、勤務の原版、訂正理由、承認の申請番号と判断者、採用版、月計を[隔離環境で復元](recovery.md#L44)する。労働者名簿・賃金台帳の電子保存では、監督時に必要な項目をすぐに表示し、写しを提出できるところまで実演する。[仙台市雇用労働相談センターの電子保存と提示の解説](https://sendai-elcc.mhlw.go.jp/manage-wp/wp-content/themes/sendai-elcc/assets/file/file003_jp.pdf#page=42)
- [会社の標準項目](../packages/core/src/contexts/company/revision/domain/values/company-resource-attributes.value.ts#L69)だけでは生年月日や本人住所等が揃わない。事業場ごとの労働者名簿と賃金台帳は導入先で補完し、労働日数、労働時間、時間外、休日、深夜の記録と突き合わせる。取得する個人情報は必要範囲に限る。[長野労働局の名簿・賃金台帳の項目](https://jsite.mhlw.go.jp/nagano-roudoukyoku/content/contents/roudoujyouken_handbook202602-3.pdf#page=1)

## 文書間で分担を合わせる箇所

[記録を担う設計判断](decisions/001-record-not-judge.md#L9)に従い、会社の制度選択や個別の法的判断は導入先で行う。以下の説明は、実装の裏付けが揃うまで運用手順と区別して読む。

- [労基法の調査文書](references/laws/労働基準法.md#L58)は年休管理簿の出力と取得不足・協定上限の警告を基盤の担当としている。[休暇](features/attendance/leave.md#L61)と[勤務予定](features/attendance/attendance-schedules.md#L59)では管理簿完成や自動警告は導入先の範囲。基盤では実績・適用版・未照合項目を返すと決め、判定・警告の実行者を明記するのが一案。
- [通知](features/system/notifications-and-integrations.md#L111)は長時間労働の本人通知の経路を記載する一方、[安全衛生](features/safety/occupational-health.md#L159)では送信や面接を伴わない通知管理は対象外。通知機能の存在、対象者抽出、時間数を伝えた記録の三つを別々に検収する。
