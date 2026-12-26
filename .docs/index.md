# Open Base

## ビジョン

現場が作ったアプリから、初日から会社の正式な業務データを使えるようにする。人が直接操作しても、AIに任せても、権限を一時的に広げても、誰が何を根拠に実行したかを会社が後から検証できるようにする。

## ジョブ

- 数人の会社の経営者と総務。勤怠、取引先、営業、案件、請求を、別々の製品を契約せずに一つの正本で回したい。
- 現場の担当者。従業員名簿を複製せずに、自分の業務の台帳をAIと一緒に作りたい。
- 専門業務の開発者。認証、権限、承認、監査、会社の台帳を作り直さずに、業界固有の業務だけを開発したい。

## 解決する問題

- 現場のアプリが従業員名簿を複製し、異動や退職が反映されないまま権限が残る。
- AIに任せた操作で、誰の権限で何を見て何を変えたかが残らない。
- 法令が求める記録の保存と訂正の履歴を、数人の会社では満たす手段がない。

## 原則

- 主な利用の入口はMCPとし、認可と不変条件はAPI側で強制する。
- 承認はSystem、会社上の資格はCompany、業務の事実は各業務contextが持つ。依存は業務context、Company、Systemの一方向。
- 未定義、候補ゼロ、評価できない操作は拒否する。
- 法令に関わる機能は記録の真正性と保存を持ち、法定の判定と申告は導入先に任せる。[[decisions/001-record-not-judge|判断の記録]]
- 機能と操作の[[features/system/risk-levels|危険度]]に応じて、監査、承認、再認証の統制をかける。
- 業務の操作はAPIが全て備える。MCPは業務の読み書き、CLIはアカウントと従業員の管理に使う。人の判断だけは専用の画面で行う。

## やらないこと

- 業界固有の業務。別のリポジトリで開発し、公開された接続点からこの基盤を使う。
- 給与計算、源泉徴収、送金や引き落としなどの決済、信用調査、法的・医学的な判断。会計と消費税は対象に含める。[[decisions/002-accounting-in-scope|判断の記録]]
- 業務用の一覧と編集の画面。
- 社内固有の設定、秘密値、実データを公開のソースに含めること。

## 技術スタック

- Cloudflare WorkersとD1。理由: 会社ごとに小さく配備でき、MCPとAPIを同じ入口で提供できるため。
- Hono。理由: API、リモートMCP、判断の画面を一つのWorkerで合成できるため。
- Better Auth。理由: パスワード、パスキー、OIDCを配備ごとに選んでも、同じセッションの検証で扱えるため。
- Drizzleと手書きのSQLの移行。理由: 制約とトリガーで版と追記だけの履歴をデータベース側でも守るため。

## 機能と構成

- [[setup|管理者と会社の初期化]]。サインインとローカル MCP の接続。
- [[deployment|業務の設定と配備]]。機能の組み合わせ、承認手続き、リリース。
- [[features/index|機能一覧]]。System、Company、業務ごとの機能と、実装状況、危険度。
- [[references/laws/index|法令と保守]]。機能が従う法令と、改正と切り替えの予定。
- [[architecture|設計]]。四つの責務、依存の方向、コードで検査する境界、配備。
- [[contexts|業務の分類と境界]]。分類と所有者、確定者と引き渡す事実、受入のシナリオ。
- [[api-schema|API Schema]]。認証、エンドポイントの構造、エラー。
- [[glossary|用語集]]。業務の言葉とコードの名前の対応。

## 判断の記録

- [[decisions/001-record-not-judge|法令に関わる機能は記録を持ち、判定と計算を持たない]]
- [[decisions/002-accounting-in-scope|会計と消費税を対象に加える]]
- [[decisions/003-feature-risk-levels|機能と操作に危険度を宣言し、統制を強制する]]
- [[decisions/004-domain-taxonomy-and-naming|分類とcontextを単数の名詞で名付け、会社の価値の流れで並べる]]
- [[decisions/005-drizzle-built-d1-statements|SQLはDrizzleで組み、D1の文として一つのバッチで実行する]]
- [[decisions/006-party-identity-and-relationship|社外の組織、人物、所属、連絡先、取引先を分類externalで別々に持つ]]
- [[decisions/007-agent-and-device|エージェントと端末をSystemのcontextとして持つ]]（提案）
- [[decisions/008-declarative-pages|画面を宣言の定義として持ち、表示のパッケージとして配る]]（提案）
- [[decisions/009-calculation-under-risk-control|計算と判定を規則の版と危険度の統制の下で持つ]]（提案）
- [[decisions/010-audit-split|呼び出しと閲覧の監査を業務のD1から分ける]]（提案）
- [[decisions/011-external-links|社外の組織と人物を外部リンクで照合し、名前とメールアドレスの似方では統合しない]]
- [[decisions/012-work-records-are-correctable|工程と作業報告、業務の実行履歴は改善のための記録として消せるようにする]]
- [[decisions/013-low-value-records-are-loose|危険度の低い記録は、理由を省いて直せ、消せるようにする]]
- [[decisions/014-catalog-heads|版を追記する台帳に、記録ごとの最新の版を一行で持つ表を置く]]
- [[decisions/015-work-records-leave-no-log|業務の記録はログを残さず、見られる人なら誰でも消せるようにする]]
- [[decisions/016-check-with-if-before-save|保存の前の確認はifで書き、お金と在庫だけを保存と同時に確かめる]]
- [[decisions/017-cli-manages-accounts-and-employees|CLIはアカウントと従業員の管理だけを持つ]]
- [[decisions/018-flat-folders-and-no-unused-code|フォルダは種類までにし、使われないコードと型の借用を残さない]]
- [[decisions/019-no-one-time-migration-or-unused-foundation|一度だけの移行と、使う業務の無い基盤の機能を持たない]]
- [[decisions/020-export-only-the-purpose|ファイルの目的だけを公開する]]
- [[decisions/021-personnel-actions-require-connected-records|人事発令は公開履歴へ接続した記録だけを変える]]
- [[decisions/022-rerun-refused-writes-once|断られた書き込みは入口が一度だけ実行し直す]]
- [[decisions/024-save-company-changes-with-actor-and-audit|会社の保存に、書く主体の確かめと監査を並べる]]
- [[decisions/025-keep-attachments-in-their-own-tables|添付を、添付と保全の表だけで使えるようにする]]
- [[decisions/026-check-company-changes-around-the-touched-records|会社の変更の整合は、触れた記録とその参照先だけを保存の前に確かめる]]
- [[decisions/027-keep-todays-company-state-as-a-copy-of-the-ledger|会社の今日の状態は、台帳から作り直せる写しの表に置く]]
- [[decisions/028-keep-teams-beside-departments|持ち主が一員を決めるチームを、部署と同じ表に置く]]
- [[decisions/029-compute-personnel-actions-from-the-ledger|人事発令、雇用、所属、責任を、会社の台帳だけで計算する]]
- [[decisions/030-keep-only-the-current-row|直した履歴を読まない記録は、版を足さず今の行だけを持つ]]
- [[decisions/031-leads-before-opportunities|分類marketingを足し、確かめる前の相手をリードとして商談の前に置く]]
- [[decisions/032-keep-only-limits-with-a-reason|理由を一行で言える上限だけを残す]]
- [[decisions/033-accept-any-file-and-serve-it-inert|どの種類のファイルも預かり、取り出しで守る]]
- [[decisions/034-give-roles-to-departments-and-teams|ロールを部署とチームに付け、アカウントに効くロールを一つのviewから読む]]
- [[decisions/035-company-defined-opportunity-stages|商談の段階は会社が決め、終わりの種類だけを決まりにする]]
- [[decisions/036-seal-attachments-in-chunks-and-stream-them|添付の本体を小さく分けて暗号化し、溜めずに流す]]
- [[decisions/037-price-lists-hold-only-a-name|価格表は名前だけを持ち、出した見積の条件は後の価格で変えない]]
- [[decisions/038-waive-approvals-by-deployment-setting|承認を省く範囲は配備の設定で決め、省いた根拠を記録に残す]]
- [[decisions/039-return-linked-files-through-their-record|記録に結んだファイルは、その記録を持つ業務が返す]]
- [[decisions/040-same-tools-for-everyone|道具の一覧は誰にも同じにし、機能の設定で消す]]
- [[decisions/041-convert-a-lead-in-resumable-steps|取引開始は記録ごとに確定し、識別子を元の記録から決めて、続きから終わらせる]]
- [[decisions/042-count-target-actuals-from-won-opportunities|営業目標の実績は、受注の台帳でなく、受注の段階にいる商談から数える]]
- [[decisions/043-open-files-through-the-records-they-are-on|記録に付けるファイルは自分の権限を持たず、付いた記録の権限で開く]]

## 機能の候補

決定前の候補。必要になれば[[features/app/connected-apps|現場アプリ]]で始め、汎用の規則で守れない判断が要るときに専用の機能にする。

- 社外向けの受付フォームと公開ページ。
- 保守作業とシステム移行の記録。
