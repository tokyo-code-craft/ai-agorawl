# 00-overview: 全体像

## 目的

- AIにテーマを与えて議論させ、その過程をWebで確認できるシステムを作る。
- 見る人の楽しみは、議論の勝ち負けではなく、議論の過程と、勝ち負けをどう判断したかを見ること。審判ごとの見方の違い(採点のばらつき)も見どころとして扱い、ばらつきをなくす方向には直さない。
- 開発の目的は、自身の学習兼遊びと、エンジニアとしてのポートフォリオ。
- 完成後、解説動画をYouTubeに公開する(→ `06-explainer-video`)。

## 名称

| 項目 | 名称 | 状態 |
|---|---|---|
| システム名(英語) | Agorawl(agora + brawl) | 確定 |
| 日本語名 | AI言い合いバトル | 確定 |
| リポジトリ名 | `<屋号のGitHub organization>/ai-agorawl` | 確定 |
| リソース名の接頭辞 | `agorawl` に統一(CloudFormationのスタック名は `Agorawl` + スタック名。例: `AgorawlData`) | 確定 |

## 確定している方針

| 項目 | 内容 | 状態 |
|---|---|---|
| 議論形式 | ディベート(対立型) | 確定 |
| 視聴方法 | リアルタイム視聴 | 確定 |
| 公開範囲 | 公開予定だが、当面は自分のアカウントのみ(システムの利用者の範囲。リポジトリの公開は「リポジトリの公開」) | 確定 |
| 使用モデル | Bedrock と Azure(Microsoft Foundry)の複数モデル混在。システムは AWS に置き、Azure にはモデルを呼ぶためのリソースだけを置く(→ `01-architecture`「Azure の構成」) | 確定 |
| 配信方式 | API Gateway WebSocket | 確定 |
| 表示粒度 | ターン単位 | 確定 |
| 議論役 | 先攻・後攻の2役(司会は置かない)。先攻と後攻は、議論ごとに指定する2つの立場(例:「週休3日制」と「週休2日制(現状維持)」)を受け持つ。別モデル同士の対戦を基本とし、同じモデルも設定できる | 確定 |
| 開発方法 | Claude Code。仕様は `docs/` のマークダウン経由で管理 | 確定 |
| リポジトリ | モノレポ(1リポジトリ) | 確定 |
| 実装言語 | TypeScript(CDK、Lambda、SPA、`contract/` の型定義) | 確定 |
| PRレビュー | PRの作成・更新時に、GitHub Actions(`anthropics/claude-code-action`)でClaudeが自動レビューし、PRにコメントする。認証はClaudeのサブスクリプション(Max)のトークン(Secret: `CLAUDE_CODE_OAUTH_TOKEN`)。レビューの観点とコメントの言語(日本語)は `CLAUDE.md` に書く。レビューは `code-review` プラグインの手順どおり、子エージェントで行わせる(本体だけで判断させない)。指摘がないときのコメントも日本語にする。PR への push のたびにレビューする(すでにコメントした PR もとばさない)。前の回と同じ指摘は書かず、毎回のまとめのコメントに、レビューしたコミットの ID を書く | 確定 |

## 領域の一覧(目次)

| 領域 | 内容 |
|---|---|
| [01-architecture](../01-architecture/README.md) | AWS構成、スタック分割、制約 |
| [02-data-model](../02-data-model/README.md) | テーブル設計、起動入力 |
| [03-engine](../03-engine/README.md) | 議論の進行、役割、判定 |
| [04-app](../04-app/README.md) | HTTP API、WebSocket、画面、認証 |
| [05-persona-illustration](../05-persona-illustration/README.md) | 人格定義、イラストの生成手順 |
| [06-explainer-video](../06-explainer-video/README.md) | 解説動画の自動生成 |

## 領域間の関係

- ① 議論エンジン(`03-engine`)と ② 起動・表示(`04-app`)は、DynamoDBの発言データだけでつながる。
- 両者の取り決め(テーブル、起動入力)は `02-data-model` と `contract/` が正本。
- `contract/` を変えたら `02-data-model` を更新する。
- 人格定義(`05`)は `participants` から参照され、動画(`06`)はそのイラストを流用する。

## 開発の進め方

1. 共通の取り決め(テーブル設計、起動入力)を確定する。
2. ① 議論エンジンを作り、画面なしで議論が動くことを確認する。
3. ② 起動・表示を作る(ダミーの発言データで①と並行して着手可能)。

## 公開・見せ方の方針

| 項目 | 内容 | 状態 |
|---|---|---|
| 公開形態 | YouTubeなどの屋号アカウントのコンテンツの一つとして公開。専用アカウントは作らない | 確定 |
| 重複確認 | GitHubは組織配下のため不要。商標は、収益化・独立製品化する場合のみ確認 | 確定 |
| 検索対策 | 「Agrawal」(姓)と誤認され得るため、タイトル・説明に「AI言い合いバトル」を併記する | 推奨 |

### リポジトリの公開

開発に使うリポジトリ(`tokyo-code-craft/ai-agorawl`)を、Issue・PR・開発の経緯(#6)ごと公開する。Issue・PR・コメント・コミットのメッセージは、公開されるものとして書く(書き方は `CONTRIBUTING.md`「Issue・PR・コメントに書く文章」と `CLAUDE.md`「Issue と PR」)。

| 項目 | 内容 | 状態 |
|---|---|---|
| 開発に使うリポジトリ | Issue・PR・#6 ごと公開する | 確定 |
| コミットの作者の扱い | 初期のコミットの一部には、個人のメールアドレスなど、今の決まりと違うアドレスが入っている。これは例外として許容し、履歴は書き換えない。それ以外のコミットは、noreply のアドレスにする(`CONTRIBUTING.md`「コミット」) | 確定 |
| ライセンス | MIT(コード、文書、画面の絵のすべて)。`LICENSE` に書く | 確定 |
| README | 外の人向けに、何ができるか、動かし方(AWS のアカウントが要る)、費用の注意、Issue と PR の受け付けを書く | 確定 |
| Issue と PR | Issue は受け付け、外の人の PR は受け付けない。GitHub の設定で、PR を作れるのを Collaborators だけにする(`pull_request_creation_policy: collaborators_only`)。README にも書く | 確定 |
| 外の人の PR と PR の自動レビュー | PR の自動レビューは `pull_request` で動かす。フォークから出た PR で動いたワークフローには、シークレット(`CLAUDE_CODE_OAUTH_TOKEN`)が渡らない。シークレットが渡る `pull_request_target` は使わない | 確定 |
| `main` のルールセット | `main` に、次の4つの決まりを入れる。例外(バイパス)は置かず、管理者も従う。①消せない(Restrict deletions)。②強制 push できない(Block force pushes)。③PR を通さずに変えられない(Require a pull request before merging)。承認の数は0(書き込める人が1人で、1以上にすると自分の PR をマージできないため)。マージの方式は、マージコミット・squash・rebase のどれでもよい。④PR のレビューのコメントが、すべて解決済みでないとマージできない(Require conversation resolution)。秘密の検出の知らせが残っているとマージさせない決まり(Require secret scanning alerts are resolved。試験提供)は、ルールセットを作る REST API の文書に書き方が載ったら足す。チェックが通るまでマージさせない決まり(Require status checks to pass)は、テストを動かす CI ができるまで入れない | 確定 |
| リポジトリの設定 | 秘密の検出(secret scanning)と push protection を有効にする。push protection は、秘密の値の入った push を GitHub が断る。Dependabot は、脆弱性の知らせ(Dependabot alerts)だけを有効にする。知らせは、使っているライブラリ(`package-lock.json` などから読む)に脆弱性が見つかると、書き込みの権限を持つ人にメールと Security の画面で知らせる。PR を作る機能(脆弱性の修正の Dependabot security updates、版の更新の Dependabot version updates)は使わない(`.github/dependabot.yml` は置かない) | 確定 |
| 公開用のリポジトリ `ai-agorawl-public` | もう写さない。最後に写した中身のまま公開しておき、リンクを書いた所(解説動画の概要欄など)をすべて `ai-agorawl` に書き換えたら消す。`ai-agorawl` への案内は足さない(暫定で残すだけのため) | 確定 |

## 検討事項(未決)

- 見せ方の補強案: README整備(構成図、デモGIF)、設計判断の記録、閲覧専用の公開ページ、Zenn記事、議論の定期動画化、モデル比較の発信、運用面(費用の目安、削除手順)の提示。優先度は、README・設計判断の記録・閲覧専用ページが高い。
- 公開時の保護: 利用上限、テーマ入力の制限(公開前に別途設計する)。
- 閲覧専用の公開ページを作る場合、生成文に不適切な出力が含まれないかの確認が必要。
