# 業務の分類と境界

分類は利用者が機能を探すための見出し。contextは、同一性、変更の決定者、確定の時点、訂正の方法がまとまる単位。分類の名前から権限や導入の依存関係を推測しない。依存の方向と配置は[[architecture|設計]]にある。

## 境界の決め方

誰が何を確定するか、その言葉がどの業務で通じるか、訂正すると何が変わるかを先に決める。データの一覧、画面、利用者の肩書だけでは分けない。

同じ画面を使う人でも、会社の従業員としての所属と、案件での役割は別の有効期間を持つ。異動だけで案件の責任者を変えない。一方、本人と上長が一枚の評価票を別の権限で扱う場合は、同じ版と確定の条件を共有する。閲覧の範囲と実行できる操作を分け、一枚の票を二重に保存しない。

ディレクトリの数とcontextの数は一致するとは限らない。同じ用語と規則で扱える複数の集約は、一つのcontextに置ける。営業活動と商談のように同じ用語を使う単位は、保存の単位が分かれていても一つの業務モデルとして検討する。

## 業務ごとの確定者と引き渡す事実

- 取引先。台帳の編集者が名称と役割の有効期間を登録する。他の業務には取引先の識別子と有効な版を渡す。
- 商品。商品の担当者が提供期間と標準価格を決める。選べる提供物の版を渡す。
- 商談。営業の担当者が見込み、商談化、失注を記録する。見積に使える商談と相手を渡す。
- 見積。提出者が明細と提示額を固定する。提示の条件と版を渡す。
- 承認。指定された判断者が、その回の申請を審査する。判断の結果と証跡を渡す。
- 受注。受注の担当者が、承認済みの提示条件と顧客の回答を照合して記録する。引き渡せる明細と数量を渡す。
- 案件。案件の担当者が、どの明細の何個を担当するかを登録する。割り当ての残りと取消を渡す。
- 契約。契約の担当者が、締結した条件と期間を版で記録し、変更、更新、解約を新しい版として足す。取引先の識別子と版、原本の添付は参照として持ち、取引先の台帳と添付を書き換えない。
- 購買。依頼した人が依頼の内容を記録して承認に回し、発注の担当者が承認を受けた依頼の版を明示事項とともに発注として固定する。受領、検査、協議、支払いを済ませた事実を版として足す。取引先と契約の識別子と版は参照として持ち、承認の結果はSystemの判断を使う。
- 採用。求人の選考に関わる従業員が、候補者の受付、評価、段階の進行、不採用を記録し、内定の案はSystemで案を記録した人と異なる人の承認を受けてから内定にする。承諾した候補者は、会社の台帳に登録した従業員の識別子を一度だけ記録して引き渡す。従業員台帳には書き込まず、Companyからは在籍と従業員の有無だけを読む。選考を終えた候補者は求人ごとの期限で消去し、事実と識別子だけを残す。

受注と案件では一件の数え方が変わる。案件を作った後も営業が合意した数量は変わらず、案件の取消で変わるのは残りの割り当てられる数だけ。

## 分類と所有者

分類とcontextの名前は[[decisions/004-domain-taxonomy-and-naming|分類と名前の規則]]に従う。分類は業務の領域、contextは一緒に確定する単位で、どちらも単数の名詞にする。複数形はデータベースの表とAPIのパスだけで使う。分類は会社の価値の流れの順に並べる。

### 基盤

- system。identity、authorization、workflow、audit、attachment、notification、delivery、integration、record。誰がどの資格で操作し、何を判断し、どんな証跡を残したか。
- company。organization、employment、workforce、personnel、profile、audit、revision、kernel。自社の人、雇用、所属、発令、判断資格。revisionは会社の資源の版、履歴、変更の記録を持ち、kernelは会社の全contextで共有する識別子、日付、組織の識別、エラーを持つ。会社の監査は主体に従業員の情報を関連付ける。

### 人と時間

- talent。review、development、meeting、survey、recognition、recruitment。評価、本人の育成記録、面談、調査と回答、称賛と月の上限、求人と候補者の選考から内定と引き渡しまで。
- attendance。shift、schedule、leave。本人の実績、勤務予定と残業申請、休暇の届出と取得を独立して記録する。

### 取引の相手と商品

- party。counterparty、contact。取引先の役割と期間、社外担当者と所属の期間を別々の権限で管理する。一社が顧客にも仕入先にもなるため、役割に中立な取引先として持つ。
- catalog。offering。自社が提供する物品とサービス。

### 売る・買う

- commerce。opportunity、activity、quotation、order、contract、purchase。見込み客の商談化と失注・再開、営業活動の記録と取消、見積の版と提示条件、受注と取消、取引先との契約の版と更新・解約の期限、購買と外注の依頼・発注・受領・検収と支払期日。targetを加える予定。

### 届ける

- work。project、task、routine。何を引き受け、誰がどう実行し、何を記録したか。routineは繰り返す業務の定義と実行の記録。planを加える予定。
- support。予定。inquiry。社外からの問い合わせと対応の履歴。取引先の台帳と分け、顧客対応の記録として持つ。

### お金

- accounting。予定。journal、invoice、expense、tax、budget、fixed-asset。仕訳と帳簿、請求と入金、経費精算、消費税、予算と実績、固定資産と償却。

### 統べる・守る

- governance。予定。resolution、shareholder、regulation。株主総会と取締役会の決議と議事録、株主名簿、規程と労使協定の版と周知。
- compliance。予定。report、incident、privacy-request。通報と相談、事故と漏えい、個人情報の請求と提供の記録。通報の記録は管理者や監査の閲覧からも分ける。

### 支える

- goal。予定。objective。会社の目標と指標。Companyの人と組織の正本とは分け、業務の分類として持つ。
- asset。equipment、booking。個体の状態と貸与先、施設ごとの時間枠と予約者。licenseを加える予定。
- knowledge。document。文書の版と閲覧者、引用した原資料、照合の結果。announcementを加える予定。
- app。collection。現場で定義するアプリ、項目と参照、レコード、公開版、アクセスの範囲。

記録の公開範囲は知識管理が持つ。人事発令や承認の効力は各業務の正本で判定する。業界固有のモデルは外部で開発する。

### 旧名との対応

コードの置き場所、APIのパス、`apps/web/src/lib` の置き場所は新しい名前に移した。`apps/web/src/lib` は業務のcontextの名前（`review`、`project`、`task`、`routine`、`collection`）で置く。データベースの表は `0025_context_table_names.sql` で、所有するcontextの名前を接頭辞にした名前へ改めた。

利用者から見える名前もcontextの名前にそろえた。旧名は受け付けない。

- 機能のキー（`ENABLED_OPT_IN_APPS` と `DISABLED_DEFAULT_APPS` の値）はcontextの名前。`development`、`meeting`、`survey`、`recognition`、`recruitment`、`review`、`shift`、`schedule`、`leave`、`counterparty`、`contact`、`offering`、`opportunity`、`activity`、`quotation`、`order`、`contract`、`purchase`、`project`、`routine`、`equipment`、`booking`、`document`、`collection`。記録の作成に別のcontextが欠かせない機能は、前提の機能が無効なら無効になる。対応は `apps/web/src/api/http/features/feature-route-registry.ts` が持つ。
- 権限のキーの接頭辞はcontextの名前。`review:`、`project:`、`routine:`、`collection:`、`document:`、`counterparty:`、`equipment:`。調査の回答は `survey_response:`。付与済みのロールは `0028_context_permission_keys.sql` が書き換えた。
- CLIのコマンド名とMCPの道具の名前もcontextの名前。`base collection`、`base project`、`base routine`、`base counterparty`、`base document`、`base equipment`、`base survey-response`、`collection_search`、`project_records`、`routine_runs`、`counterparty_records`、`document_records`、`equipment_records`、`survey_response_records` など。

次の名前は、保存済みの記録や外部との取り決めと結び付くため旧名のまま残っている。

- 取引先の拡張台帳のID `ext:customer`。現場アプリの記録が保存している。機能と権限は `counterparty` で判定する。
- 案件の参照の種類 `customer` と、外部台帳の接続の設定 `PROJECT_CUSTOMER_CONNECTOR`。外部台帳との取り決めに含まれる。
- 評価の承認手続きの文脈 `performance-review` と、完了の操作のキー `performance-review.goals.approve`、`performance-review.evaluation.approve`。過去の承認記録が参照する。
- System と Company の権限のキー（`org:`、`iam:` など）。初期の移行には、対応する機能の無い `thanks_redemption:` と `shift_swap:` も残っている。受信箱の件数を外部の業務が合成するときの判断資格として使う。

## 取引先と提供物

一社が顧客でも仕入先でもある場合、取引先の識別子は一つ。顧客としての利用停止は仕入先の関係の終了を意味しない。取引先そのもの、担当者と所属の期間、取引上の役割を区別する。同名やメールアドレスの一致だけで統合しない。自社の従業員台帳と社外の連絡先を自動で結合しない。

提供物の識別子は名称を変えても維持する。標準価格の有効期間、見積の提示条件、受注の合意内容、実際に提供した内容は別の事実で、商品名の変更や価格改定で確定した内容を書き換えない。在庫の個体や社内の貸与品を商品コードだけで識別しない。

たとえば研修サービスを一社に二回販売すると、取引先と提供物は各一件、商談と受注は各二件。二回目の値引きはその見積の版に記録する。一件の受注を複数の案件に分けられるよう、受注と案件の識別子は独立させる。営業を使わずに直接案件を始める経路も残す。

## 受入のシナリオ

- 既存の台帳と案件をつなぐ。案件は顧客が必須、商品が任意。新しく指定するときに各台帳の閲覧権限と有効状態を確かめ、検証できなければ拒否する。利用停止の後も既存の案件の工数記録と完了を妨げない。
- 取引先と提供物を整える。担当者、所属の期間、複数の役割、提供物の版と提供期間を扱う。既存の識別子を維持し、履歴、再送キー、権限、監査の対応を確かめる。既存の顧客を法人と決めつけない。
- 営業から実行へつなぐ。失注、見積の改訂、承認の差し戻し、受注の取消、部分的な案件化、再送を扱う。同じ引き渡しの再試行で案件を重複して作らない。
- 社内の業務を揃える。本人が記録した能力、面談で共有した内容、評価者が記録した評価を分ける。出退勤、予定、休暇は互いに書き換えない。案件の工数を勤怠に転用しない。簡単な図書の貸出は現場アプリで扱う。
- すべての入口で確かめる。業務間の直接の依存を避け、読み取りは合成側でまとめて解決する。案件の閲覧だけで顧客の別名や担当者の情報を開示しない。件数を増やしても参照先ごとの問い合わせが増えないこと、権限の取消との競合、例外利用、監査の保存失敗時の取り消し、人とAIの識別を確かめる。
