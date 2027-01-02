---
id: F404
name: 商談
slug: sales-pipeline
aliases:
  - 見込み客
  - 引き合い
  - 商談の段階
  - 商談の担当
  - 商談の関係者
  - パイプライン
layer: business
context: commerce/opportunity
status: 実装済
decision: 決定
risk: 低
tier: 必須
nature: 台帳と出来事
keep: 事実
common: はい
truth: 基盤
universal: 3
use: 3
value: 3
replaceable: 3
leak: 3
audit: 1
upkeep: 1
source: 1
tables: 3
operations: 10
enablement: opt-in
feature_key: opportunity
permissions:
  - opportunity:read
  - order:read
  - opportunity:write
  - opportunity:stage
settings:
  - COMPANY_TIME_ZONE
laws:
  - GDPR
  - 不正競争防止法
  - 個人情報保護法
  - 景品表示法
  - 特定商取引法
retention: 導入先が定める
reviewed: 2026-12-26
---

# 商談

一件の売り込みを、会社が決めた段階で、引き合いから受注か失注まで追う。商談のための電話、打合せ、訪問、メールは[[activities|活動]]に残し、商談を指す。

## 持つ理由

- 持つ理由: 進んでいる売り込みと見込みの額を残すために持つ。
- 使わない方がよい場合: 問い合わせがそのまま受注になる商いは要らない。見込みの額を会計の売上に使わない。

## できること

- 商談の段階を会社が登録し、名前、確度、並び順を直す。何も無い会社は、最初の段階を登録してから商談を作る（[[decisions/035-company-defined-opportunity-stages|判断の記録]]）。
- 引き合いを、使っている段階のどれかで記録する。取引先、担当、関係者、期日、見込みの金額は未確定のままでよい。
- 段階を替えて、進める、飛ばす、戻す、受注にする、失注にする、終わった商談を進行中に戻す。
- 段階で絞り、そこにいる商談を探す。使わなくなる段階から、商談を移すときに使う。
- 担当の従業員と担当の部署を決め、それぞれで商談を絞る。
- 商談に関わる社外の人物を、この商談での役割と一緒に残す。人物の識別子で、その人が関わる商談を探す。
- 元になった[[leads|リード]]と、きっかけになった[[campaigns|キャンペーン]]を指し、それぞれで商談を絞る。キャンペーンごとの商談の数と額は、キャンペーンの集計で見る。
- 失注の理由（`loss_reason`）を残す。理由ごとに数えたい会社は、失注の段階を理由の数だけ登録する。
- 商談が始まった日と、商談の説明を残す。引き合いの経緯や頼まれた内容を、名前を長くせずに書くときに使う。
- 間違えて作った商談を取り消し、一覧と見込みから外す。戻すこともできる。
- 誤って記録した商談と、一度も使っていない段階を、全ての版ごと消す。版の理由は省け、書いたときは版に残す。

APIは `/api/commerce/opportunities`（`stage_id`、`owner_employee_id`、`organization_unit_id`、`lead_id`、`campaign_id`、`status` で絞れる。`search` は、名前の一部か、取引先か関係者の識別子に一致する商談を探す）と `/api/commerce/opportunities/stages`、消すときは `DELETE /api/commerce/opportunities/:opportunity` と `DELETE /api/commerce/opportunities/stages/:stage`（`expected_revision` に読んだ最新の版）を使う。MCPは `list_opportunities`、`save_opportunity`、`delete_opportunity`、`list_opportunity_stages`、`save_opportunity_stage`、`delete_opportunity_stage` を使う。

## 商談の集計と保存

- `GET /api/commerce/opportunities/aggregate` と `aggregate_opportunities` は在籍と `opportunity:read` を確認する。`from`、`to` は両端を含む会社の暦日で最長366日。商談の期日 `close_on` で絞る。一覧でも同じ期間を指定できる。期日未定と取消は集計に含めない。
- `group_by` は段階 `stage`、担当 `employee`、部門 `department`、期日の月 `month` のいずれか。担当・部門の未設定は `null` にまとめる。絞り込みは `outcome`（`open`、`won`、`lost`）、`stage_id`、`owner_employee_id`、`organization_unit_id`。件数、金額未定の件数、金額が決まった商談の合計円を返す。100組を超える場合や整数を正確に表せない場合は422を返す。
- `GET` と `POST /api/commerce/opportunities/reports` は本人の条件を一覧・保存する。道具は `list_opportunity_reports` と `save_opportunity_report`。`conditions` に集計と同じ条件を渡し、題、説明、任意の `dashboard` 名と `position` を保存する。初版は `expected_revision=0`、訂正や非表示（`archived=true`）は現在の版を指定する。同じ要求の再送には同じ冪等キーを使う。
- `GET /api/commerce/opportunities/dashboard` と `run_opportunity_dashboard` は `dashboard` 名で位置順に最新の条件を8件ずつ実行する。`id` と任意の `revision` で一つの条件も実行できる。毎回閲覧権限を確かめる。返すのは条件の版と、実行時の商談から数えた結果。過去の数字そのものは保存しない。

## 正式な受注額と照合する

`list_opportunities` の `reconcile` に `orders` を指定する。通常の商談閲覧に加え、受注の機能と `order:read` が要る。履歴とは併用しない。商談ごとの `order_review.orders` に照合した受注の識別子、版、通貨、額、状態が入る。取消分を除いた受注合計が `ordered_yen`、商談の額からそれを引いた差が `difference_yen`。読んだ受注の識別子と版を監査する。

100万円の見込みで80万円の注文を受けた場合、差は20万円で `review`。担当者が注文書を確かめ、追加受注の予定が無ければ商談の版を指定し、額を80万円に訂正して再照合する。商談の途中であれば総額と一部受注額を分けて記録する。円以外や安全に合計できない額は `not_comparable`、受注の記録が無ければ `no_orders`。受注の取消は商談の額を自動では変えない。

## 業務の規則

- 段階は、名前、終わりの種類（`outcome`）、確度（`probability`、0から100の整数の百分率）、並び順（`position`）、使うかどうか（`status`）を持つ。終わりの種類は、進行中（`open`）、受注（`won`）、失注（`lost`）のどれかで、登録した後に変えない（`opportunity_stage_outcome_fixed`）。受注の段階の確度は100、失注の段階の確度は0に限る。
- 段階の一覧は並び順の小さい順に返し、同じ数なら識別子の順にする。並べ替えは段階を一つずつ直し、途中で同じ数になってよい。
- 段階の名前と確度を直すと、その段階にいる商談の表示と今の見込みがすぐ変わる。過去の商談も新しい名前で読める。前の名前と確度は段階の履歴に残る。
- 使わなくなった段階（`inactive`）では、商談を始められず、ほかの段階から移せない（`opportunity_stage_unavailable`）。今そこにいる商談は、ほかの項目を直せ、別の段階へ移せ、見込みにも数え続ける。
- 商談のどれかの版が指す段階は消さない（`opportunity_stage_referenced`）。データベースも、段階の削除と、無い段階を指す商談を拒否する。
- 期日（`close_on`）は、進行中の商談では受注か失注になる見込みの日、終わった商談ではその日を表す。前の見込みの日は履歴に残る。
- 受注の段階に移すには、取引先と期日が要る（`opportunity_won_incomplete`）。相手と日が決まらない受注は、どの取引先のどの期間にも数えられない。進行中と失注の段階では、取引先が無くても受ける。引き合いの初めは相手の会社が決まっていないことがあり、関係者だけが分かっている商談も追えるようにする。
- 失注の理由は、失注の段階のときだけ書け、省ける。文の長さでは断らない。
- 取引先のある商談を書くには、いつも取引先の機能と参照の権限が要る（`customer_reference_forbidden`）。取引先を決めるときと、失注でない段階へ移すときは、今日有効な顧客の役割も要る（`opportunity_customer_unavailable`）。今日の日付は、会社のタイムゾーン（`COMPANY_TIME_ZONE`）で決める。
- 確定した取引先は差し替えない（`opportunity_customer_fixed`）。誤りは、消して登録し直すか、失注にして新しく登録する。
- 担当は、従業員（`owner_employee_id`）と部署（`organization_unit_id`）を別々に持ち、どちらも空でよい。決めるときと替えるときだけ、今日在籍する従業員か（`opportunity_owner_unavailable`）、今日ある部署か（`opportunity_organization_unavailable`）を確かめる。退職した従業員や無くなった部署が担当の商談も、担当を替えなければ、ほかの項目を直せる。退職や異動で担当を自動では替えない。
- 担当の従業員が担当の部署に属するかは確かめない。担当は商談を見つけるために使い、商談を読む権限や変える権限を与えない。
- 関係者（`stakeholders`）は、[[external-people|社外の人物]]と、省ける役割の並びで、先頭を主な相手とする。人数では断らず、同じ人物は一度だけ入れる。取引先に属する人かは確かめないので、紹介した人も入れられる。役割はこの商談でのもので、名前の横に一行で出すため200字までにする。相手の組織の中での決裁の役割は[[external-affiliations|社外の所属]]に付ける。
- 関係者のいる商談を書くには、いつも社外の人物の機能と参照の権限が要る（`person_reference_forbidden`）。記録の無い人物は断る（`opportunity_stakeholder_unavailable`）。商談のどれかの版の関係者になった人物は、関係者から外した後も、商談を消すまで消せない（`person_referenced`）。
- リード（`lead_id`）とキャンペーン（`campaign_id`）は、どちらも省ける。省いた版は前の版のものを引き継ぎ、`null` で外す。書いた版でだけ、それぞれの機能と参照の権限（`lead_reference_forbidden`、`campaign_reference_forbidden`）と、記録があること（`opportunity_lead_unavailable`、`opportunity_campaign_unavailable`）を確かめる。
- 最新の版が指すリードとキャンペーンは、それぞれの側で消さない。誤って入れたリードを消せなくならないように、指し直すか外せば消せるようにし、前の版には識別子だけが残る。
- キャンペーンで絞った一覧は、下に置いたキャンペーンの商談も返し、キャンペーンの集計と同じ商談になる。下のキャンペーンを読むので、キャンペーンの機能と参照の権限が要る（`campaign_reference_forbidden`）。
- 商談を直すときも、担当の従業員、担当の部署、関係者を必ず送る。無ければ `null`、`null`、空の並びにする。書き忘れて前の担当と関係者を消すことを防ぐ。
- 始まった日（`opened_on`）と説明（`description`）は、どちらも省ける。省いた版は前の版のものを引き継ぎ、`null` で外す。始まった日は会社の今日までに限る（`opportunity_opened_in_future`）。受注した後に記録する商談もあるので、期日より後でも断らない。説明の長さでは断らない。
- 状態（`status`）は、使っている（`active`）か取り消した（`cancelled`）かを表し、段階とは別に持つ。取り消しは、間違えて作った商談や、二重に作った商談に使う。売り込みが終わった商談は、失注の段階に移す。省いた版は前の版の状態のままにする。
- 取り消した商談は、一覧、見込み、[[sales-targets|営業目標]]の実績、キャンペーンの集計に出ない。`status=cancelled` で絞るか、識別子で一つを読むときだけ返す。版、指すもの、前から指している記録は残る。
- 取り消した商談を新しく指せない。[[quotations|見積]]は作るのも提出するのも、[[orders|受注]]は確定するのも断り、[[activities|活動]]、[[inquiries|問い合わせ]]、[[signatures|署名の記録]]、[[client-project|案件]]は、前から指しているものだけを直せる。
- 取り消した商談も直せる。`status` に `active` を送ると戻せて、段階と期日は取り消す前のまま残る。失注でない商談を戻すときは、段階を移すときと同じく、今日有効な顧客の役割が要る。
- 見込みの金額（`amount_yen`）は円の整数で、版ごとに直せる。[[sales-targets|営業目標と予測]]は、進行中の商談では受注済みの額（`partial_won_yen`）を実績に、残りの額に段階の確度を掛けて見込みに、受注の段階の商談ではこの額をそのまま実績に数える。[[orders|受注]]の合計と違えば、この額を受注に合わせて直す。
- 商談の閲覧では、取引先、担当、関係者、リード、キャンペーンは識別子だけが見え、名前や連絡先はそれぞれの台帳で別に認可する。関係者の役割は商談が持つので、商談を閲覧できる人に見える。
- 段階を登録し、直し、消すのは、段階を決める権限（`opportunity:stage`）を持つ人とする。名前と確度は会社の全ての商談の表示と見込みを変えるので、商談を変更する権限（`opportunity:write`）だけでは変えられない。
- 消すときは読んだ最新の版を前提にする。保存、閲覧、削除のログは残さない（[[decisions/015-work-records-leave-no-log|判断の記録]]）。成功した後の再送は404を返す。
- [[activities|活動]]と、[[inquiries|問い合わせ]]の最新の版と、見積、受注、[[signatures|署名の記録]]、[[sales-targets|営業目標]]の見込みの写し、[[client-project|案件]]のどれかの版が指す商談と、[[files|ファイル]]が付いた商談は消さない。入口が削除の前に参照を読み、`opportunity_referenced` で断る。商談が指す取引先は、取引先の側で消さない。

## 法令と保守

- [[GDPR]]は、EU の居住者に商品やサービスを提供する導入先に適用され得る。適用されるかの判断と処理の法的根拠は導入先が担う。
- [[不正競争防止法]]で商談の情報を営業秘密として守るには、秘密として管理していることが要る（2条6項）。基盤は閲覧を権限で限るが、閲覧のログは残さない。
- [[個人情報保護法]]では、商談の名前、説明、失注の理由に相手の担当者の個人情報が入り得る。関係者の識別子と役割も、社外の人物の台帳と合わせれば本人が分かるので、個人情報として扱う。氏名と連絡先の写しは持たない。安全管理措置（23条）の範囲で、閲覧を営業全体を見られる人に限る。見積、受注、署名の記録のどれかが指す商談は消せないので、その関係者になった人物も消せない。本人が消去を求めたときは、消せない理由を[[privacy-requests|個人情報の請求と提供記録]]に残す。
- [[景品表示法]]は、優良誤認や有利誤認などの不当な表示を禁じる（5条）。表示の内容と根拠の版は[[offerings|商品・サービス]]で持つ。
- [[特定商取引法]]は、消費者との訪問販売や電話勧誘販売などを規律する。商談の相手が消費者なら当たり得るため、消費者との取引にあたるかは導入先が判断する。
- 2027年1月17日に個人情報保護法の罰則の改正が施行され、2028年7月16日までに改正法の原則部分が施行される。特定商取引法の検討会の法案の提出は確かめていない。

## 対象外

- 段階ごとの必須の項目、受注の後に直せる人など、会社ごとの営業の決まり。利用側の入口で確かめる。理由は[[scope/adopter-choice|会社ごとの決まりと選択]]。
- 営業目標と売上予測。[[sales-targets|営業目標と予測]]で扱う。理由は[[scope/other-feature|ほかの機能が持つもの]]。
- まだ取引の話になっていない相手の氏名と連絡先。[[leads|リード]]で扱う。理由は[[scope/other-feature|ほかの機能が持つもの]]。
- 営業メールの一斉送信。理由は[[scope/output-and-integration|出力、連携、外への発信]]。
