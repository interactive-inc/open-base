# 用語集

業務の言葉と、コードで使う名前の対応。[[boundaries/index|境界]]ごとに並べる。同じ言葉でも、境界が違えば意味が違ってよい。違うものは[[boundaries/index|同じ言葉で意味が違うもの]]に並べた。見出しの英語名は型やクラスの名前に一致させる。制度と法令の言葉は[[references/laws/index|法令と保守]]に置く。

## 全ての境界で同じ意味の言葉

### 版 - Revision

一件の記録を変更するたびに増える番号。変更する側は読んだときの版を添え、保存時に現在の版と一致しなければ競合として拒否する。

### 冪等キー - IdempotencyKey

同じ書き込みを再送したときに二重に記録しないための鍵。同じ鍵で内容が違う要求は拒否する。

## 認証と権限

### 主体 - Principal

操作する者の単位。人、AI、他のサービスのいずれも主体として扱い、監査記録には主体と代理の連なりを残す。

### アカウント - Account

主体がサインインして使う利用者の単位。停止すると、そのアカウントに結び付く全ての資格が使えなくなる。

### 外部IDの結合 - IdentityBinding

OIDC などの外部の識別子とアカウントの対応。発行者と主語の組で一意にする。

### 機械用資格情報 - MachineCredential

他のサービスが API を呼ぶための資格。人のサインインとは別に発行し、取り消せる。

### ロール - IamRole

技術的な権限の束。会社上の判断資格の代わりにはしない。[[features/system/roles-and-permissions|ロールと権限]]

### ロールの割当 - RoleBinding

アカウントにロールを範囲付きで与えた記録。

### グループのロール - GroupRoleBinding

部署かチームにロールを付けた記録。一員は、いる間だけそのロールの権限を持つ。[[features/system/roles-and-permissions|ロールと権限]]

### 再認証 - StepUpGrant

危険度の高い操作の直前に、直前のサインインで本人を確かめた証明。短い時間だけ有効になる。

### AIへの付与 - AgentGrant

AI に任せる操作の範囲と期限。[[features/system/ai-authority|AIの代理実行と例外権限]]

## 承認

### 手続き - SystemProcedure

申請から判断、反映までの流れの定義。公開した版ごとに固定し、途中の申請は申請時点の版で進む。

### 提案 - Proposal

判断にかける内容と、その要約の値。判断者は要約が一致する提案だけを判断できる。

### 判断依頼 - DecisionTask

ある提案について、資格を持つ候補者に判断を求める単位。候補が誰もいなければ進めない。

### 判断 - Decision

承認、却下、差し戻しの記録。専用の判断画面からだけ記録できる。[[features/system/approvals|申請と承認]]

### 委任 - Delegation

判断や操作の権限を、期間と範囲を決めて別の主体に任せた記録。

### 実行許可 - ExecutionAuthorization

判断が済んだ提案を、決めた内容のとおりに一度だけ反映してよいという許可。

### 本人の証明 - HumanAttestation

人が自分で判断したことの証明。AI や機械用資格情報の操作と区別する。

## 監査

### 履歴の例外 - HistoryException

通常は書き換えない履歴に、理由と承認を付けて例外の訂正を加える記録。

### 監査記録 - SystemAuditEvent

誰が、誰の代理で、何に対して、何をして、どうなったかの記録。追記だけで、変更しない。[[features/system/audit|監査と証跡]]

## 添付

### 添付の保全 - AttachmentPreservation

証拠として使う添付を、消去や置換から守る指定。

## 通知

### 通知 - NotificationMessage

宛先に伝える内容。送り主のアカウントと、送った時の名前を持てる。宛先ごとに届いた記録は配信として別に持つ。

### 配信 - NotificationDelivery

通知を一つの宛先へ届けた記録。届いた日時、既読、非表示を持つ。

### 外部接続 - SystemConnector

APIやwebhookなどで外部とつなぐ接続点の定義。[[features/system/notifications-and-integrations|通知と外部連携]]

## 人と組織

### 会社の版 - CompanyRevision

一社の一つのコマンドが確定する、会社の事実の一版。事実は有効期間と版付きで持ち、変更は全て履歴に残る。確定する前の変更の内容は CompanyChange と呼ぶ。

### 人 - Person

従業員であるかどうかに関わらない、個人の識別の単位。

### 従業員 - Employee

会社で働く人の記録。雇用、所属、責任はこの記録に結び付く。[[features/company/workforce|会社と従業員台帳]]

### 雇用 - Employment

従業員と会社の雇用関係の期間と形態。

### 組織単位 - OrganizationUnit

部署などの組織の一つ。有効期間を持ち、改編で親子関係が変わる。[[features/company/organization|組織と判断資格]]

### 所属 - Assignment

従業員が組織単位に属した期間。主務と兼務を区別する。

### 責任 - Responsibility

組織単位の長などの、会社上の責任を持つ期間。

### 人事発令 - PersonnelAction

異動、昇格、休職などの発令の記録。[[features/company/personnel|人事発令]]

### 役員等の任期 - officer

取締役、代表取締役、監査役、会計参与、執行役、代表執行役、会計監査人の一つの任期。Companyの人物を指し、従業員を兼ねるときだけ従業員を添える。法人の会計参与と会計監査人は名称と法人番号で持つ。就任の日から退任の日の翌日までの半開区間で、社外の旨は届け出た属性として持つ。従業員の社内の役職とは別に持つ。[[features/company/officers|役員等の任期]]

### 休業日の暦 - CompanyCalendarEntity

会社の一つの年の、毎週閉じる曜日と、それと違う日。会社が開いている日（営業日）は、この暦から求める。会社の時間帯で決める今日の日付を「会社営業日」と書く所があるが、それは会社が開いているかを表さない。`company/calendar`。[[features/company/company-calendar|休業日の暦]]

### 判断資格 - OrganizationalAuthority

ある時点に誰が会社上の判断をしてよいかの判定。所属、責任、委任を根拠として残す。

### アカウントと従業員の対応 - AccountEmployeeLink

サインインするアカウントと、会社の従業員の結び付き。

## 社外の相手

### 取引先 - Customer

取引する相手方の法人や個人。社外の組織か社外の人物を主体として指し、自社との取引の役割と期間、会社が付ける番号（別の取引先と重ならない）、任意の担当の従業員を持つ。[[features/external/customers|取引先]]

### 取引先の主体 - CounterpartySubject

取引先が指す社外の組織か社外の人物。最初の版から変えず、一つの組織か人物を二つの取引先から指さない。

### 取引先の口座 - BankAccountEntity

取引先に払うときの振込先の一件。銀行、支店、種類、番号、名義とその読みを持ち、番号を変えると前の番号が理由とともに履歴に残る。送金はしない。`external/bank-account`。[[features/external/bank-accounts|取引先の口座]]

### 与信の限度額 - CreditLimitEntity

取引先に掛けで売ってよいと会社が決めた額の、一回の決定。通貨、額、効く日、見直す日、根拠を持ち、申請した人と異なる人の承認を受けて効く。額を改めるときは新しい決定を作る。信用調査はしない。`external/credit-limit`。[[features/external/credit-limits|与信の限度額]]

### 取引前の確認 - ScreeningEntity

取引を始める前に、社外の組織か人物を人が確かめたことの一件。依頼、結果（懸念の有無）、取り消しのどれかの状態を持ち、結果には確かめた日、方法、いつまで有効かを付ける。確かめ直すときは新しい確認を作る。取引してよいかは表さない。`external/screening`。[[features/external/screenings|取引前の確認]]

### 社外の連絡先 - ContactEntity

社外の人物、所属、組織、部署が持つメールアドレス、電話番号、FAXの番号、住所の一件。用途と有効期間を持ち、メールアドレスにはメールが届かなかった日も残す。旧い社外担当者を人物、所属、連絡先に分けたもの。`external/contact`。[[features/external/contacts|社外の連絡先]]

### 宣伝のメールの同意と拒否 - MarketingEmail

メールアドレスの連絡先に、日付と根拠とともに残す、宣伝のメールを受け取ることの同意と拒否。一度記録したら消さず、日を前に戻さない。

### 電話を断られた記録 - CallRefusal

電話番号の連絡先に、断られた日と理由で残す、もう電話を掛けないでほしいという相手の意思。断った人にまた掛けないために、一度記録したら消さず、日を前に戻さない。[[features/external/contacts|社外の連絡先]]

### FAXを断られた記録 - FaxRefusal

FAXの番号の連絡先に、断られた日と理由で残す、もうFAXを送らないでほしいという相手の意思。電話を断られた記録と同じ決まりで、番号の数字が同じでも電話とは別に数える。[[features/external/contacts|社外の連絡先]]

### 社外の組織 - OrganizationEntity

自社の外の法人や団体。取引が無くても持てる。名称と読み、別名、法人番号、外部リンク、状態と、自社が調べた相手の仕事と規模（業種、従業員数、資本金、売上高、決算の月など）、代表者の名前を持つ。自社が把握した情報で、社内の組織とは別に持つ。`external/organization`。[[features/external/external-organizations|社外の組織]]

### 法人番号 - CorporateNumber

国税庁長官が法人等に指定する13桁の番号。先頭の1桁が検査用数字。

### 社外の部署 - DepartmentEntity

社外の組織の中の部署。期間ごとの名称と親の部署を持ち、改称、親の付け替え、統合、廃止を期間の区切りで表す。[[features/external/external-organizations|社外の組織]]

### 社外の組織図 - DepartmentChart

ある日に存在する社外の部署を、その日の名称と親で並べたもの。

### 組織どうしの関係 - OrganizationRelationEntity

一つの社外の組織が、もう一つの団体の会員、別の法人であるもう一つの親会社、同じ法人であるもう一つの支店のどれかであること。始まりと終わりの日を持ち、同じ向きの同じ二つの組織の同じ種類の関係は、期間を重ねない。[[features/external/external-organizations|社外の組織]]

### 社外の人物 - PersonEntity

自社の外の人。氏名と読み、別名、外部リンク、状態を持ち、同名でも統合しない。社内の人（Person）とは別の記録。`external/person`。[[features/external/external-people|社外の人物]]

### 外部リンク - ExternalLink

別のシステムで同じ社外の組織か人物を指す、種類と ID の組。種類は小文字の英字と数字を、点、下線、ハイフンでつないだ自由な文字列。同じ記録かは種類と ID の完全一致だけで決め、種類 `email` の ID だけを小文字にそろえる。一つの外部リンクは最新の版がそれを持つ一つの記録にだけ属する。[[decisions/011-external-links|判断]]

### 登録 - OrganizationRegistration

外部リンクで社外の組織か人物（`PersonRegistration`）を探し、無ければ作る操作。見つけた一つの記録には足りない外部リンクと別名だけを足し、別々の記録が見つかれば何も書かない。名前やメールアドレスの似方では照合しない。

### 社外の所属 - AffiliationEntity

社外の人物が社外の組織に、任意で部署を添えて、どの役職でいつからいつまでいたか。部署を登録していなければ、部署の名前をそのまま残せる。兼任はできるが、同じ人物、組織、部署の期間は重ねない。社内の所属（Assignment）とは別の記録。`external/affiliation`。[[features/external/external-affiliations|社外の所属]]

### 決裁の流れでの役割 - AffiliationRole

社外の所属に付ける、相手側での起案、決裁、影響、利用者の役割。事実ではなく自社が把握した情報として、記録した人、根拠、確かめた日とともに残す。

### 社外のメモ - OrganizationNoteEntity、PersonNoteEntity

社外の組織、部署、人物に残すメモ。読める人を絞り、閲覧した識別子と版を監査に残す。本文は監査に含めない。

## 商品

### 提供物 - Offering

会社が提供する商品やサービス。[[features/catalog/offerings|商品・サービス]]

### 価格表 - PriceList

地域や販路で価格を分けるための、名前の付いた区分。金額は持たず、提供物のプランの価格が価格表を指す。どの価格表も指さない価格は標準価格と呼ぶ。`catalog/offering`。[[features/catalog/offerings|商品・サービス]]

## 営業

### リード - LeadEntity

まだ取引の話になっていない相手の一件。会社名か氏名しか分からないことがあり、確かめた相手は社外の組織と人物に入れる。一件の売り込みを追う商談とは別に持つ。`marketing/lead`。[[features/marketing/leads|リード]]

### 取引開始 - ConvertLead

リードの相手を、社外の組織、人物、所属、連絡先、取引先として記録し、頼まれれば商談も作り、最後にリードを取引を始めた状態（`converted`）にする操作。途中で止まっても、同じ要求をもう一度送れば続きから終わる。`marketing/lead`。[[features/marketing/leads|リード]]

### キャンペーン - CampaignEntity

多くの相手にまとめて声を掛ける企画の一件。電話、メール、FAX、催しなどの手段を一つ持ち、ほかのキャンペーンを親にして束ねられる。`marketing/campaign`。[[features/marketing/campaigns|キャンペーン]]

### 名簿 - CampaignMemberEntity

一つのキャンペーンで声を掛ける相手の並び。一人ごとに、リードか社外の人物を指し、進み具合、反応のあった日、担当を持つ。氏名と連絡先は持たない。`marketing/campaign`。[[features/marketing/campaigns|キャンペーン]]

### 商談 - Opportunity

引き合いから受注または失注までの一件の営業。任意の担当の従業員と部署、関わる社外の人物（関係者、`stakeholders`）を持ち、元になったリードときっかけのキャンペーンを指せる。間違えて作ったものは取り消し、戻せる。[[features/commerce/sales-pipeline|商談]]

### 商談の段階 - OpportunityStage

会社が決める商談の進み具合。名前、並び順、確度と、進行中、受注、失注のどれかの終わりの種類（`outcome`）を版で持つ。終わりの種類は変えない。[[features/commerce/sales-pipeline|商談]]

### 活動 - Activity

相手との電話、メール、打合せ、訪問と、そのための作業の、予定か済んだ記録。人物、組織、リード、商談、契約、キャンペーンのどれかを必ず指す。[[features/commerce/activities|活動]]

### 指す記録 - ActivityReference

活動の相手、用件、同席した従業員。種類（`person`、`organization`、`lead`、`opportunity`、`contract`、`campaign`、`employee`）と識別子で表し、先頭が主な相手になる。

### 見積 - Quotation

提示した条件と明細を版ごとに固定した記録。[[features/commerce/quotations|見積]]

### 受注 - Order

合意した条件を固定した記録。後から提供物を訂正しても変わらない。[[features/commerce/orders|受注]]

### 営業目標 - Target

期間と対象（会社全体、組織、担当者）ごとの受注額の目標。責任者と閲覧の範囲を版で持つ。[[features/commerce/sales-targets|営業目標と予測]]

### 確度 - probability

受注に至ると見込む割合。整数の百分率で、商談の段階が一つだけ持つ。受注の段階は100、失注の段階は0になる。[[features/commerce/sales-pipeline|商談]]

### 見込み - Forecast

期日が期間に入る、進行中の段階にいる商談の金額に、段階の確度を掛けた額の合計。[[features/commerce/sales-targets|営業目標と予測]]

### 達成の見通し - TargetOutlook

期間の実績と見込みの合計と、目標との差。実績は、期日が期間に入る、受注の段階にいる商談の金額の合計。計算に使った目標の版、時点、商談の版と段階の確度を含む。[[features/commerce/sales-targets|営業目標と予測]]

### 見込みの写し - TargetSnapshot

ある時点の達成の見通しを一度だけ記録したもの。後で商談と段階を直しても変わらず、後の実績と比べる。[[features/commerce/sales-targets|営業目標と予測]]

## 契約

### 契約 - Contract

取引先と合意しようとしているか、締結した条件、期間、更新、解約を版で持つ記録。変更と更新は新しい版にし、締結した版は変えない。[[features/commerce/contracts|契約]]

### 署名の記録 - SignatureEntity

外の署名の製品か紙で署名する書類の一件。準備、送付、締結、取り消しのどれかの状態と、宛先、送った原本、外の書類の ID、署名を頼む期限、署名した日、返ってきた書類を持つ。送った後は宛先と原本と期限を変えない。署名が有効なことは表さない。`commerce/signature`。[[features/commerce/signatures|署名の記録]]

## 購買と支払の依頼

### 購買 - Purchase

社内の依頼から、承認、取引先への発注、受領、検収、支払いの記録までを版で持つ記録。発注の明示事項と支払期日の上限は、発注日で選んだ規則の版で当てる。[[features/commerce/purchasing|購買と外注]]

### 支払依頼 - PaymentRequestEntity

届いた請求書を払ってよいかの承認を取る、一件の記録。相手、税込の額、期日、払い方、証憑を持ち、出した人と異なる人の承認を受けて承認済みになる。送金はせず、払った事実は購買か仕訳に残す。`accounting/payment-request`。[[features/accounting/payment-requests|支払依頼]]

## 在庫

### 在庫の品目 - InventoryItemEntity

数を数える単位。商品を識別子と版で指し、最小の単位と評価の方法を持つ。[[features/commerce/inventory|在庫]]

### 入出庫 - InventoryMovementEntity

品目の数が、置き場で増えるか減った事実。[[features/commerce/inventory|在庫]]

### 引当と出荷 - InventoryDispatchEntity

受注のために数を押さえ、指示し、出荷するまでの記録。[[features/commerce/inventory|在庫]]

## 案件

### クライアント案件 - ClientProject

受注を引き受けて進める案件と、その工数。受注の前から始めた案件は、元の商談を指せる。[[features/work/client-project|クライアント案件]]

### 作業の区切り - ClientProject.work_items

案件の工数を分けて数える単位。名前と、開いているか閉じたかだけを持つ。日付と担当を持つ工程とも、依頼と承認を持つ作業依頼とも別のもの。[[features/work/client-project|クライアント案件]]

### 工程 - PlanPhase

案件を分けた作業の単位。予定の開始日と終了日、担当者、前に終える工程、進み具合を版で持つ。親の工程の下に置ける。[[features/work/project-plans|工程と依存]]

### 節目 - PlanPhase（milestone）

案件の中で日付を確かめる一日の点。工程と同じ表に種類で区別して持ち、依存を持てるが子を持たない。[[features/work/project-plans|工程と依存]]

### 依存 - PlanPhase.depends_on

工程の前に終える工程。終了から開始への前後関係だけを持ち、循環させない。[[features/work/project-plans|工程と依存]]

### 当初の予定 - Baseline

工程の最初の版の開始日と終了日。現在の予定との差を日数で示す。[[features/work/project-plans|工程と依存]]

### 作業報告 - PlanReport

工程の担当者が日ごとに書く作業の内容、課題、作業した時間。案件の工数と勤務時間には数えない。[[features/work/project-plans|工程と依存]]

## 依頼と実行

### 作業依頼 - SystemWorkItem

一件の依頼と、引き受け、結果の提出、承認、引き継ぎ。[[features/work/tasks|作業依頼]]

## 請求と売上

### 請求の予定 - BillingPlanEntity

一つの取引について、いつ、いくら請求するかを、番号の付いた回に分けて持つ記録。回は請求前、請求済み、取り消しのどれかで、請求済みの回は、請求した日と請求書の番号を持つ。元の受注、案件、契約を一つだけ指すか、どれも指さない。請求書は作らない。`accounting/billing`。[[features/accounting/billing-plans|請求の予定]]

### 売上の計上 - RevenueScheduleEntity

一つの取引の売上を、月ごとの行に分けて持つ記録。月は予定か計上済みのどちらかで、計上済みの月は、計上した日を持つ。元の受注の明細、案件、契約を一つだけ指すか、どれも指さない。仕訳の計上とは別で、帳簿の額は変わらない。`accounting/revenue`。[[features/accounting/revenue-schedules|売上の計上]]

### 請求書 - Invoice

受け手、交付の日、支払期日、明細と、発行者の登録番号、税率ごとの対価の合計と税額を持つ適格請求書の版。下書きを訂正し、本人以外の承認を受けた版を交付する。交付した請求書は変えず、承認を受けた取消と修正した請求書で直す。[[features/accounting/invoicing|請求と入金]]

### 返還の請求書 - ReturnInvoice

返品や値引きで返す額を、交付した元の請求書を指して税率ごとに示す請求書。税率の組ごとに元の請求書の額を超えない。[[features/accounting/invoicing|請求と入金]]

### 入金 - InvoicePayment

受け取った日、額、方法と、交付した請求書ごとの消し込みを持つ記録。受け取った事実は変えず、消し込みだけを版を足してやり直す。払い過ぎは消し込んでいない額として残る。[[features/accounting/invoicing|請求と入金]]

### 売掛金 - Receivable

交付した請求書の税込の額から、交付した返還の請求書と入金の消し込みを引いた残り。支払期日を過ぎて残りのある請求書を、期日を過ぎた請求として一覧する。[[features/accounting/invoicing|請求と入金]]

## 消費税

### 課税区分 - TaxCategory

明細ごとに付ける消費税の区分。標準税率、軽減税率（飲食料品、定期購読の新聞）、非課税、不課税、免税。区分から税率を選ぶのは基盤、区分にあたるかを判断するのは導入先。[[features/accounting/consumption-tax|消費税]]

### 規則の版 - TaxRateVersion

施行日と最後に当てる日の付いた、税率、経過措置、控除の割合、仕入の上限の値。取引の日付で選び、公開した版の値は変えない。計算の結果に版を残し、後から根拠を辿れるようにする。[[features/accounting/consumption-tax|消費税]]

### 消費税の登録情報 - TaxProfile

自社か取引先の、課税事業者か、適格請求書発行事業者の登録番号と登録の期間、登録を確かめた日と方法を版で持つ記録。自社の版は請求書の端数処理も持つ。[[features/accounting/consumption-tax|消費税]]

## 帳簿

### 勘定科目 - JournalAccount

導入先が決める番号、名称、区分、有効期間と補助科目を持つ科目の版。番号と区分は変えず、計上した明細が使う科目は取り消せない。[[features/accounting/journals|仕訳と帳簿]]

### 仕訳 - JournalEntry

日付、摘要、取引先、借方と貸方の行を持つ取引の記録。下書きを訂正し、本人以外の承認を受けた版を計上する。計上した仕訳は変えず、取消の仕訳と新しい仕訳で訂正する。[[features/accounting/journals|仕訳と帳簿]]

### 締め - JournalPeriod

月か年度の期間を締めた記録。締めた期間の日付の仕訳は計上できない。締めと解除は申請の版を承認に回してから確定する。[[features/accounting/journals|仕訳と帳簿]]

### 予算 - Budget

年度の月ごとに勘定科目と組織の単位で立てる額の版。下書きを直し、本人以外の承認を受けた版を確定する。[[features/accounting/budgets|予算と実績]]

### 補正 - Budget（amendment）

確定した予算に足す下書きの版。承認を受けて確定するまで、前に確定した版が有効な予算のまま残る。[[features/accounting/budgets|予算と実績]]

### 予実 - BudgetVariance

確定した予算と、締めた月の計上した仕訳の実績を科目と月ごとに比べた結果。差は実績から予算を引いた額で、使った予算の版と仕訳を読んだ範囲と時点を持つ。[[features/accounting/budgets|予算と実績]]

### 固定資産 - FixedAsset

取得日、供用の日、取得価額、耐用年数、償却の方法と処理の区分、所在の市町村を持つ会計上の資産の版。取得価額が基準以上の登録、償却の計算に依る訂正、除却と売却は本人以外の承認を受けて記録する。[[features/accounting/fixed-assets|固定資産と償却]]

### 期間の償却 - FixedAssetRun

事業年度と最後の月を指定し、使用中の資産ごとに前に記録した月の次の月からその月までの償却額を記録したもの。合計を仕訳の下書きにし、締めた期間には記録しない。[[features/accounting/fixed-assets|固定資産と償却]]

### 備忘価額 - ResidualValue

定額法と200%定率法で償却を終えた資産に残す1円の帳簿価額。除却するまで台帳に資産が残ることを示す。[[features/accounting/fixed-assets|固定資産と償却]]

## 経費

### 経費 - Expense

従業員が立て替えて支払った日、支払先、用途、税込の明細、証憑を持つ版。本人が下書きし、本人以外の承認を受けた版を承認し、精算の担当者が払い戻した事実を記録する。承認した経費は承認を受けた取消と新しい申請で直す。[[features/accounting/expenses|経費精算]]

### 証憑 - ExpenseEvidence

経費に付ける領収書や請求書の添付。内容のハッシュ、名前、形式、大きさ、電子で受け取ったか紙を読み取ったか、受け取った日を版に固定し、訂正でも外さない。同じ内容の証憑は取り消していない二つの経費で使えない。経費を読める人のほかに、その版の申請を判断する人が開ける。支払依頼の請求書も、同じ項目を版に固定し、同じように開ける。[[features/accounting/expenses|経費精算]]

## 給与の結果

### 給与の結果 - PayrollResultEntity

外の仕組みが計算した、一人の一回の支払の支給、控除、差引の額と、労働日数と時間。基盤は計算しない。`accounting/payroll`。[[features/accounting/payroll-results|給与の結果]]

## 資金

### 自社の口座 - CashAccountEntity

自社がお金を置く所。銀行の口座のほか、手元の現金と電子マネーを含む。番号は下4桁だけを持つ。取引先の口座（BankAccountEntity）とは別の記録。`accounting/cash`。[[features/accounting/own-accounts|自社の口座と資金の見通し]]

### 残高 - CashBalanceEntity

人が、ある口座の、ある日の終わりの額を確かめた事実。今の銀行の残高でも、帳簿の預金の残高でもない。`accounting/cash`。[[features/accounting/own-accounts|自社の口座と資金の見通し]]

### 入出金 - CashMovementEntity

口座のお金が動いた事実。送金を頼むものではない。請求書への入金の消し込み（InvoicePaymentEntity）と、購買の支払の記録とは別に、口座の側から見て書く。`accounting/cash`。[[features/accounting/own-accounts|自社の口座と資金の見通し]]

### 見通し - ForecastCashService

最後の残高に、請求と支払依頼の期日と額を足し引きした計算。読むたびに求め、保存しない。`accounting/cash`。[[features/accounting/own-accounts|自社の口座と資金の見通し]]

## 採算

### 採算 - ProjectProfitService、OfferingProfitService

案件か商品の、売上から費用を引いた額。受注、売上の計上、購買、経費、工数、在庫の記録から読むたびに計算し、保存しない。仕訳の損益とは別の、管理のための数。`accounting/profitability`。[[features/accounting/project-profits|案件と商品の採算]]

### 時間単価 - LaborRateEntity

工数を原価に直す一時間の額。会社に共通か一つの案件の標準で、効く日を持つ。従業員の給与の額ではない。`accounting/profitability`。[[features/accounting/project-profits|案件と商品の採算]]

## 勤怠

### 出退勤 - Shift

一勤務の出勤、休憩、退勤の記録。[[features/attendance/attendance-shifts|出退勤]]

### 勤務予定 - Schedule

勤務の予定と残業の申請。[[features/attendance/attendance-schedules|勤務予定と残業申請]]

### 休暇 - Leave

休暇の届出と取得の記録。[[features/attendance/leave|休暇の届出と取得]]

## 採用

### 求人 - Posting

募集の時に明示する労働条件、選考の段階、選考に関わる従業員、候補者の情報を消去するまでの日数を版で持つ記録。[[features/talent/recruitment|採用]]

### 応募 - Application

候補者の情報と一件の求人への応募を版で持つ記録。評価、段階、内定、承諾か辞退、従業員台帳への引き渡しを版として足す。同じ人の別の応募は候補者の識別子で結び付ける。System の申請（Application request）とは別の言葉。[[features/talent/recruitment|採用]]

### 候補者の消去 - CandidateErasure

選考を終えた候補者の全ての応募の版を削除し、消去した事実と識別子だけを残す記録。[[features/talent/recruitment|採用]]

## 評価

### 評価期間 - ReviewCycle

目標設定から評価までを行う期間。[[features/talent/performance-review|目標管理と評価]]

### 評価票 - ReviewSheet

一人の従業員の目標、実績、自己評価、上長評価とその版。

## 育成と交流

### ピアボーナス - Recognition

同僚への称賛の記録。[[features/talent/recognition|ピアボーナス]]

### 記名アンケート - Survey

公開した版ごとに設問を固定した調査。[[features/talent/surveys|記名アンケート]]

### 面談 - Meeting

二者が共有する面談の記録。[[features/talent/meetings|1対1の面談]]

### スキルと研修 - Development

本人の技能、資格、研修の記録。[[features/talent/skills-and-training|スキル・資格・研修]]

## 目標

### 会社目標 - Objective

会社か組織の期間ごとの目標。担当の組織、責任者、上位の目標、閲覧の範囲を版で持つ。[[features/goal/company-goals|会社目標と指標]]

### 指標 - ObjectiveIndicator

目標の達成を測る数の定義、単位、測り方、小数点以下の桁数、目標値。改定を版で足し、実績値は記録した時点の版を指す。[[features/goal/company-goals|会社目標と指標]]

### 実績値 - ObjectiveMeasurement

指標の実績を、時点、記録した人、根拠の参照先、出所とともに記録した値。訂正と取消を版で足す。[[features/goal/company-goals|会社目標と指標]]

### 閲覧の範囲 - ObjectiveVisibility

目標を読める人。登録した人、責任者、明示した閲覧者が既定で、担当の組織を主務とする人を加えられる。[[features/goal/company-goals|会社目標と指標]]

## 株主と決議

### 株式の種類 - ShareClass

株主名簿の株式の種類。名前と発行済みの総数を有効日とともに版で持つ。有効日は最後の異動の日より前にできない。[[features/governance/shareholder-register|株主名簿]]

### 株主名簿の記載 - Shareholder

株主名簿に記載した株主。個人か法人かの別と、名簿に書いたとおりの名前と住所を有効日とともに版で持つ。社外の人物や従業員と自動で結び付けない。[[features/governance/shareholder-register|株主名簿]]

### 記載の結び付け - ShareholderLink

株主名簿の記載と社外の人物か組織との結び付け。人が根拠とともに版で残し、記載は自分の値を持ち続ける。[[features/governance/shareholder-register|株主名簿]]

### 株式の異動 - ShareholderMovement

譲渡、発行、消却、分割、併合、その他による持株の増減。有効日、根拠、決めた日と決めた人と参照を持ち、追記だけで過去の異動を変えない。持株を負にせず、触れた種類の合計を有効日の発行済みの総数と一致させる。[[features/governance/shareholder-register|株主名簿]]

### 閲覧と謄写の請求 - ShareholderInspection

株主名簿の閲覧か謄写の請求。請求者の区分と名前、明らかにした理由、受けた日、応じたか拒んだか、拒んだ事由、応じた日を版で持つ。拒むかは判定せず、決めたことだけを記録する。[[features/governance/shareholder-register|株主名簿]]

### 株券発行会社

定款で株券を発行すると定めた株式会社（会社法117条7項）。株主名簿に株券の番号を記載する。配備の設定で選ぶ。[[features/governance/shareholder-register|株主名簿]]

### 会議 - Meeting

株主総会、取締役会か監査役会の開催。会議体、開催日と時刻、場所とオンラインの方法、議長、出席者、議題、状態を版で持つ。出席する取締役と監査役と株主は会議の日の版を固定する。[[features/governance/corporate-meetings|株主総会、取締役会、監査役会]]

### 議題の決議 - MeetingResolution

会議の議題ごとの結果。可決、否決、撤回、報告と、任意の賛否の数、特別の利害関係がある取締役を版で持つ。決議が有効かは判定しない。[[features/governance/corporate-meetings|株主総会、取締役会、監査役会]]

### 議事録 - Minutes

会議の議事の経過と結果を残す記録。下書きから確定し、確定した版は変えず、訂正は理由を付けた新しい版にする。取締役会の議事録は出席した取締役と監査役の全員、監査役会の議事録は出席した監査役の全員の検証できた署名がそろうまで確定しない。[[features/governance/corporate-meetings|株主総会、取締役会、監査役会]]

### 議事録の署名 - MinutesSignature

議事録の版への出席者の署名、記名押印、電子署名の記録。外で検証した結果を添付の識別子とハッシュとともに受け取ったまま残す。[[features/governance/corporate-meetings|株主総会、取締役会、監査役会]]

### 決議の省略 - WrittenResolution

会議を開かずに、対象者の全員が提案に同意したときに決議があったとみなす手続き（会社法319条、370条）。最後の同意が届いた日時を決議の日時にする。取締役会では定款の定めが要り、監査役の異議があれば決議にしない。[[features/governance/corporate-meetings|株主総会、取締役会、監査役会]]

### 備置きの最後の日

議事録や決議の省略の書面を本店か支店に備え置く期間の最後の日。会日か決議の日を初日に算入せずに数える。[[features/governance/corporate-meetings|株主総会、取締役会、監査役会]]

## 規程

### 規程と協定 - Regulation

就業規則などの社内規程と、時間外・休日労働の協定などの労使協定の版。下書きを直し、下書きを記録した人以外の承認を受けた版を確定する。確定した版は変えず、改定は新しい版にする。[[features/governance/regulations|規程と労使協定]]

### 確定の版 - Regulation（established）

承認を受けて確定した規程の版。通し番号（version）、施行日、終了日を持ち、協定では上限の値を持つ。他の業務には、ある日に有効で周知を記録した確定の版だけを渡す。[[features/governance/regulations|規程と労使協定]]

### 規程の手続きの記録 - RegulationEvent

規程の版の周知、届出、意見の聴取、更新の担当者に知らせたこと、誤った記録の取消を、日付とともに追記した記録。手続きが法令に足りるかは判定しない。[[features/governance/regulations|規程と労使協定]]

### 規程の確認 - RegulationAcknowledgment

従業員が、周知を記録した確定の版を確認した日時の記録。同じ人が同じ版を一度だけ記録する。同意の代わりには使わない。[[features/governance/regulations|規程と労使協定]]

## 事故対応

### 事故 - IncidentEntity

情報の漏えい、滅失、毀損、不正なアクセス、誤送信などの事故の版。発見した日時と発見者は最初の版から変えず、影響を受けた記録は識別子と版の参照だけで持つ。報告の期限は発見した日時から数える。`compliance/incident`。[[features/compliance/incidents|事故と漏えいの記録]]

### 事故の経過 - IncidentEntryEntity

影響の範囲の調査、封じ込め、復旧、再発防止の措置の記録。追記だけで、訂正は元の記録を残して新しい記録で指す。

### 報告の要否の判定 - IncidentJudgmentEntity

事故を委員会に報告し本人に通知する必要があるかを、人が判断した記録の版。使った事故の版と事実、判定した人と日時、結果を持ち、変えるときは理由を残す。この基盤は判定せず、区分から報告が要るかもしれない目印だけを示す。

### 報告と通知の記録 - IncidentReportEntity

速報、確報、GDPRの通知、本人への通知などを送った記録。相手、送った日時、内容の参照を持ち、この基盤からは送らない。

### 速報と確報

漏えい等の報告の二段階。速報は知った後速やかに（目安は3日から5日）、確報は知った日を1日目として30日以内、不正の目的のおそれがあれば60日以内。目安は法令の期限ではない。

## 個人情報の請求

### 個人情報の請求 - PrivacyRequestEntity

本人か代理人からの、開示、訂正、利用停止、消去、第三者提供の停止、第三者提供の記録の開示の請求。種類、請求者、代理人、受け付けた日時は最初の版から変えず、状態を版で進める。一部に応じると断るは人の判断として承認を経て記録する。`compliance/privacy`。[[features/compliance/privacy-requests|個人情報の請求と提供記録]]

### 本人確認 - PrivacyVerificationEntity

請求者か代理人が本人であることを確かめた記録。方法、結果、確かめた日時、記録した人を持ち、書類の真偽は判定しない。応じる前に、請求者と代理人の最後の本人確認が確認済みであることを求める。

### 請求への対応 - PrivacyActionEntity

請求に応じて行ったことの記録。開示は書き出した記録の識別子と版、訂正は持ち主の業務で直した版、利用の停止は止めた範囲、消去は持ち主の業務への引き渡しの結果と消去できない理由を残す。

### 第三者提供の記録 - PrivacyProvisionEntity

個人データを第三者に提供したときと受け取ったときの記録。相手、所在国、本人、項目、根拠、記録の作り方を持ち、記録の作り方と最後の提供の日から保存期限を決める。

### 公表事項 - PrivacyNoticeEntity

保有個人データについて本人が知り得る状態に置く事項の版。題名、本文、公表した日を持ち、前の版を残す。

## 通報

### 通報と相談 - WhistleblowingReportEntity

公益通報とハラスメントの相談。匿名か記名かを通報者が選び、受け付けた日、確認の番号のハッシュ、中身だけを持ち、送った人のアカウント、セッション、IPアドレスを持たない。中身は受け付けたまま変えない。`compliance/whistleblowing`。[[features/compliance/whistleblowing|通報と相談の窓口]]

### 確認の番号 - FollowUpCodeValue

通報者がサインインせずに通報の状態を確かめ、情報を足すための160ビットの乱数の番号。受け付けの応答で返し、保存するのはハッシュだけ。

### 担当者 - 公益通報対応業務従事者

通報の中身と通報者を特定させる情報に触れる人。指定の案、Systemの承認、指定された本人の受諾を経て決まり、ロールや権限では与えられない。担当者の指定は `WhistleblowingDesignationEntity` の版で持つ。

### 通報からの除外 - WhistleblowingExclusionEntity

事案に関係する担当者を通報ごとに外す記録。本人の申し出か、ほかの担当者の記録で、外された担当者はその通報に触れられない。本人の申し出は取り消せない。

### 通報の監査 - WhistleblowingAccessEvent

担当者の読み書きと拒否、通報者の受け付けと確認の記録。Systemの監査と別の表に識別子と版だけで残し、担当者だけが読む。

## 安全衛生

### 健康の記録 - HealthRecordEntity

健康診断、面接指導、ストレスチェックの実施と同意を得た結果の記録。原本は添付の識別子とハッシュで指し、所見や病名を項目として持たない。医学的な判断と就業の判定をせず、人が聴いた意見と決めた措置だけを残す。`safety/health`。[[features/safety/occupational-health|労働安全衛生の記録]]

### 健康の情報の担当者 - HealthDesignationEntity

健康の記録を扱う産業医、衛生管理者、人事の担当者の指定。承認を受けた指定を本人が受諾して効き、扱える範囲（健康診断、面接指導、ストレスチェック）を持つ。ロールや権限だけでは扱えず、AIからは扱えない。

### 健康の情報の閲覧の記録 - HealthAccessEvent

担当者が健康の記録を一覧し、読み、記録し、消去したことの記録。読み書きと同じバッチに、Systemの監査と別の表へ識別子だけで残す。

### 委員会 - CommitteeEntity

衛生委員会、安全委員会、安全衛生委員会の構成の版。議長は一人で、委員は従業員の識別子で持つ。議事の記録は三年保存する。`safety/committee`

### 労働災害 - AccidentEntity

労働者の負傷、疾病、死亡の発生の記録。起きた日時、結果、休業の日数を持ち、原因や過失は判定しない。`safety/accident`

### 労働者死傷病報告 - AccidentReportEntity

労働基準監督署長へ出した報告の記録。遅滞なくと四半期ごとの区分、提出した日、控えの参照だけを持ち、報告そのものは導入先が作る。

## 車両と運転

### 安全運転管理者 - DrivingManagerEntity

道路交通法74条の3で自動車の使用の本拠ごとに選任する人。副安全運転管理者も同じ記録で役割を分けて持つ。従業員、使用の本拠、選任と解任の日、公安委員会への届出の日と参照を版で持ち、要件と選任が要る台数は判定しない。`safety/driving`。[[features/safety/safe-driving|安全運転管理者の業務]]

### 酒気帯びの有無の確認 - AlcoholCheckEntity

運転の前と後に、目視等とアルコール検知器で運転者の酒気帯びの有無を確かめた記録。いわゆるアルコールチェック。検知器の結果（検知した、しなかった）を表示のまま持ち、運転してよいかは判定しない。1年保存する。

### アルコール検知器 - AlcoholDetectorEntity

呼気のアルコールを検知する機器の台帳。常時有効に保持するための点検と手入れ（DetectorMaintenanceEntity）を、行った日と動いたかで残す。

### 運転の日誌 - DrivingLogEntity

運転者、車両、運転の開始と終了の日時、運転した距離を運転を終えた運転者が記録する日誌の一件。いわゆる運転日報。

### 社用車 - VehicleEntity

会社が使う自動車と二輪の車両の台帳の版。登録番号、種類、乗車定員、使用の本拠、所有かリースかと契約の参照、自動車検査証と保険の満了の日を持ち、満了の日が過ぎているかは判定しない。`asset/vehicle`。[[features/asset/vehicles|社用車]]

## 備品と利用権

### 備品 - Asset

会社の備品の台帳と貸出。[[features/asset/assets|備品と施設]]

### 備品の点検 - AssetChange.inspection

備品か施設の現物を確かめた日と結果。現物があった、壊れていた、無かったのどれか。販売する物品の数を数える棚卸とは別のもの。[[features/asset/assets|備品と施設]]

### 施設予約 - Booking

会議室などの予約。[[features/asset/facility-bookings|施設予約]]

### ソフトウェアの契約 - License

会社が契約するソフトウェアとサービスの席数、更新日、担当者。[[features/asset/licenses|ソフトウェアの契約と割当]]

### 席の割当 - LicenseAssignment

ソフトウェアの契約の一席を従業員に割り当てた記録。回収した日と担当者を足して閉じる。[[features/asset/licenses|ソフトウェアの契約と割当]]

## 問い合わせ

### 問い合わせ - InquiryEntity

社外や社内から受け付けた問い合わせ。件名、内容、経路、受け付けた日時、相手は最初の版から変えず、担当者と状態を版で進める。終了した問い合わせは再開で同じ問い合わせを続ける。問い合わせから生まれたリードと商談を指せる。`support/inquiry`。[[features/support/inquiries|問い合わせと対応履歴]]

### 台帳にいない相手 - UnknownRequester

問い合わせの相手のうち、社外の人物、組織、取引先、従業員のどれにも結び付いていない相手。名乗った名前、会社名、役職、メールアドレス、電話、住所、法人番号を、分けて受け取ったまま残す。人物か組織への結び付けは、人の本人の確認か法人番号の一致でだけ確定し、名前やメールアドレスで自動にまとめない。

### 対応の経過 - InquiryEntryEntity

問い合わせに追記する回答と社内のメモ。変更も削除もせず、訂正は元の記録を指す新しい記録として足す。回答は伝えた内容の記録で、送信はしない。

### カスタマーハラスメントの事案 - InquiryHarassmentEntity

問い合わせで起きたカスタマーハラスメントの申し出。申し出た日と従業員を持ち、設定したロールへ一度だけ引き上げる。引き上げた事案のある問い合わせは、引き上げた事案の参照の権限を持つ人にだけ見える。

### 問い合わせの消去 - InquiryErasureEntity

保存期間を過ぎた終了した問い合わせか、個人番号が紛れ込んだ問い合わせの文字列を空にする操作。消去の区分、消した人、日時を消去の記録として残す。

## 使う人の報告

### 使う人の報告 - FeedbackEntity

この基盤を使う人が出す、不具合、要望、調べごと。題、本文、報告した人は最初の版から変えず、種類、状態、ラベルを版で進める。報告した本人と、管理する人にだけ見える。社外の人から受けるものは問い合わせで、別の記録になる。`support/feedback`。[[features/support/feedback|使う人の報告]]

### 報告への返信 - FeedbackReplyEntity

使う人の報告に追記する文。報告した本人と、管理する人が書く。変更も一件ずつの削除もしない。

### 報告のラベル - FeedbackLabelEntity

使う人の報告を分ける名前。管理する人が作り、名前を変え、消す。消しても報告は残る。

## 文書と告知

### 記事 - Article

社内の知識の記事。[[features/knowledge/knowledge|知識管理]]

### 記録に付けるファイル - FileEntity

題名と、本体になる添付を版で持つファイル。商談、組織、契約など、いくつもの記録に付ける。差し替えても前の版が残る。見られる人は、付いた記録で決まる。`knowledge/file`。[[features/knowledge/files|記録に付けるファイル]]

### 付け先 - FileLink

ファイルが付いている記録の一つ。記録の種類と識別子、付けた人と時刻を持つ。いつも一つ以上ある。[[features/knowledge/files|記録に付けるファイル]]

### 社内告知 - Announcement

会社から従業員へのお知らせ。掲載した日に対象者を固定し、掲載の終了日まで対象者に見せる。[[features/knowledge/announcements|社内告知]]

### 告知の確認 - AnnouncementAcknowledgment

対象者が告知の本文の版を確認した記録。本文を変えると新しい版の確認を求める。[[features/knowledge/announcements|社内告知]]

## 現場の台帳

### 現場アプリ - AppDefinition

現場が定義する台帳の項目と規則。[[features/app/connected-apps|現場アプリ]]
