# DeepSeek の絵の記録

見た目を聞き直した経緯と、ツールの外で作った絵を、どう作ったかの記録(手で書く。仕様: `docs/05-persona-illustration/README.md`「見た目をAIに聞く」「ポーズ」「記録」)。

## 見た目を聞いた経緯

聞いたモデルは、どれも `azure/DeepSeek-V4-Pro`。

| 回 | 答えた日時 | 文面 | 答え | 結果 |
|---|---|---|---|---|
| 1 | 2026-12-12T08:39:05.640Z | ほかのグループと同じ | ふくろうと天秤のハイブリッド | Claude のフクロウと重なるため、採用しなかった |
| 2 | 2026-12-12T08:39:21.055Z | ほかのグループと同じ | 杖をついたフクロウ | Claude のフクロウと重なるため、採用しなかった |
| 3 | 2026-12-12T08:39:27.221Z | ほかのグループと同じ | フクロウと天秤のハイブリッド精霊 | Claude のフクロウと重なるため、採用しなかった |
| 4 | [answers/deepseek.json](../answers/deepseek.json) の `answeredAt` | すでにいるキャラクターのモチーフを挙げ、別のものにするよう1文を足した | ヤモリ | **採用** |

- 1回目と3回目の天秤は、審判の「論理」の印とも重なる。
- 3回ともフクロウだったため、文面に1文を足して聞き直した(ユーザーの判断)。足した文は `answers/deepseek.json` の `question` にある。
- 4回目の理由に「論点にピタリと張り付いて離れない粘り強さ」とあり、議論の場を踏まえていた。

採用しなかった答え:

1回目:

```json
{
  "motif": "ふくろうと天秤のハイブリッド",
  "reason": "議論は知性とバランス感覚が大切だから。夜目が利くふくろうの観察眼と、公平な天秤の心を組み合わせました。",
  "outfit": "左右の羽に色違いのリストバンド",
  "prop": "傾きがリアルタイムで動く小さな天秤",
  "pose": "片足立ちで首をかしげる",
  "expression": "真剣に聞いている半目",
  "imagePrompt": "A cute chubby owl-like creature with a small balance scale motif on its chest, round head tilted curiously, standing on one leg, wearing different colored wristbands on each wing, semi-closed eyes with a serious listening expression.",
  "colors": [
    "サンドベージュ",
    "コバルトブルー"
  ],
  "personality": [
    "理知的",
    "好奇心旺盛",
    "中立"
  ]
}
```

2回目:

```json
{
  "motif": "杖をついたフクロウ",
  "reason": "フクロウは知恵の象徴で討論にふさわしく、杖は議論を交通整理する司会進行役のイメージを表します",
  "outfit": "ゆるっとしたアカデミックガウンのようなローブ",
  "prop": "先端がクエスチョンマーク形に光る杖",
  "pose": "杖をトントンと床に軽くついている",
  "expression": "困り眉で微笑む",
  "imagePrompt": "A cute cartoon owl with round glasses, wearing a loose navy academic robe, holding a glowing staff with a question-mark-shaped tip, amber eyes, a gentle troubled smile, soft cream and muted navy blue feathers.",
  "colors": [
    "くすんだ紺青",
    "生成り色",
    "琥珀色"
  ],
  "personality": [
    "理知的",
    "お節介",
    "おっとり"
  ]
}
```

3回目:

```json
{
  "motif": "フクロウと天秤のハイブリッド精霊",
  "reason": "議論には「知恵（フクロウ）」と「公正さ（天秤）」が必要だから。ゆるキャラ化することで、難しい議論も親しみやすく見守る存在を目指した。",
  "outfit": "片方の羽にだけかかった大きな丸メガネと、首に巻いた水色のリボンタイ",
  "prop": "羽ペン",
  "pose": "小首をかしげて、羽ペンを持った羽を口元に当てている",
  "expression": "ほほえんでいるが、目は真剣",
  "imagePrompt": "A cute, chubby hybrid spirit creature with a round owl body and a small golden balance scale motif on its belly, wearing oversized round glasses on one eye and a cobalt blue ribbon tie. Holding a large white quill pen with one wing tip touching its beak thoughtfully.",
  "colors": [
    "サンドベージュ",
    "コバルトブルー",
    "アンバー"
  ],
  "personality": [
    "好奇心旺盛",
    "公正",
    "おせっかい"
  ]
}
```

## ツールで出した正面の候補(採用しなかった)

- Stability AI(Stable Image Core)で4枚出した。どれも体の色がミントグリーンにならず、付箋と鉛筆が描かれなかった。候補2と3には耳が付いた。そのため、正面の立ち姿は Gemini で作る。

## 正面の立ち姿(`front`)

![front](../../../app/web/public/characters/deepseek-front.png)

| 項目 | 内容 |
|---|---|
| 作った日 | 2026-12-13 |
| 使ったサービス | Google の Gemini(アプリ) |
| 添付した画像 | [openai-front.png](../../../app/web/public/characters/openai-front.png)(画風の手本) |
| 依頼文 | 下のとおり |
| 背景を消したモデル | `us.stability.stable-image-remove-background-v1:0`(`adopt-pose deepseek front` で消し、余白を切りそろえた) |

依頼文:

> 添付の絵と同じ画風(太い輪郭線の2Dイラスト、ゆるキャラ風)で、別の新しいキャラクターを1体描いてください。タコの特徴や服は使わないでください。
> 丸くふっくらしたヤモリです。体はやわらかいミントグリーン、おなかはクリームホワイトで、オレンジイエローの斑点があります。耳はなく、指先は丸い吸盤で、しっぽがあります。片目にだけ大きな丸眼鏡をかけ、ゆるく結んだ蝶ネクタイを着けています。服は着ていません。片手に小さな鉛筆、もう片方の手に無地の付箋の束を持ち、目をまんまるにして、好奇心たっぷりにほほえんでいます。
> 正面向きの立ち姿で、全身を余白をあけて描いてください。背景は白一色で、影、文字、ロゴは入れないでください。

| 回 | 結果 |
|---|---|
| 1 | ミントグリーンの体、クリーム色のおなか、オレンジイエローの斑点、片目だけの丸眼鏡(茶色の縁に鎖)、赤い蝶ネクタイ、鉛筆と無地の付箋の束。答えのとおり(答えの「片手を壁につける」は、立ち姿にするため依頼文に入れていない)。**採用** |

## 右を指さして言い合う(`debate`)

![debate](../../../app/web/public/characters/deepseek-debate.png)

| 項目 | 内容 |
|---|---|
| 作った日 | 2026-12-13 |
| 使ったサービス | Google の Gemini(アプリ) |
| 添付した画像 | [deepseek-front.png](../../../app/web/public/characters/deepseek-front.png) |
| 依頼文 | 下のとおり |
| 背景を消したモデル | `us.stability.stable-image-remove-background-v1:0`(`adopt-pose deepseek debate` で消し、余白を切りそろえた) |

依頼文:

> 添付のキャラクターの、別のポーズを描いてください。画風、体の色と斑点、片目の丸眼鏡、赤い蝶ネクタイは、添付の絵と同じにしてください。
> 体ごと画面の右を向き、片手を伸ばして画面の右を力強く指さし、口を開けて言い合っています。眉をつり上げた真剣な顔です。もう片方の手に無地の付箋の束を持っています。鉛筆は持っていません。
> 全身を余白をあけて描いてください。背景は白一色で、影、文字、ロゴ、吹き出しは入れないでください。

| 回 | 結果 |
|---|---|
| 1 | 斜め右を向き、片手で右を指さして口を開けている。眉をつり上げた顔。もう片方の手に無地の付箋の束。色と眼鏡、蝶ネクタイは正面の立ち姿と同じ。**採用** |

## 勝って喜ぶ(`win`)

![win](../../../app/web/public/characters/deepseek-win.png)

| 項目 | 内容 |
|---|---|
| 作った日 | 2026-12-13 |
| 使ったサービス | Google の Gemini(アプリ) |
| 添付した画像 | なし(指さしの絵と同じ会話で続けて頼んだ) |
| 依頼文 | 下のとおり |
| 背景を消したモデル | `us.stability.stable-image-remove-background-v1:0`(`adopt-pose deepseek win` で消し、余白を切りそろえた) |

依頼文:

> 同じキャラクターが、議論に勝って大喜びしているポーズを描いてください。目を細めて大きく笑い、鉛筆を持った手を高く突き上げ、もう片方の手に無地の付箋の束を持っています。見た目、画風、余白、白一色の背景は前の絵と同じで、影と文字は入れないでください。

| 回 | 結果 |
|---|---|
| 1 | 目をぎゅっと閉じて大きく笑い、鉛筆を持った手を突き上げ、片足を上げている。色と持ち物は正面の立ち姿と同じ。**採用** |

## 負けて落ち込む(`lose`)

![lose](../../../app/web/public/characters/deepseek-lose.png)

| 項目 | 内容 |
|---|---|
| 作った日 | 2026-12-13 |
| 使ったサービス | Google の Gemini(アプリ) |
| 添付した画像 | なし(指さしの絵と同じ会話で続けて頼んだ) |
| 依頼文 | 下のとおり |
| 背景を消したモデル | `us.stability.stable-image-remove-background-v1:0`(`adopt-pose deepseek lose` で消し、余白を切りそろえた) |

依頼文:

> 同じキャラクターが、議論に負けて落ち込んでいるポーズを描いてください。眉を下げて目をうるませ、口をへの字にして、肩としっぽを力なく下げています。鉛筆と無地の付箋の束を持った両手も、だらりと下げています。見た目、画風、余白、白一色の背景は前の絵と同じで、影と文字は入れないでください。

| 回 | 結果 |
|---|---|
| 1 | 目に涙をため、口をへの字にして、両手としっぽを下げている。色と持ち物は正面の立ち姿と同じ。**採用** |

## 考え込む(`think`)

![think](../../../app/web/public/characters/deepseek-think.png)

| 項目 | 内容 |
|---|---|
| 作った日 | 2026-12-13 |
| 使ったサービス | Google の Gemini(アプリ) |
| 添付した画像 | なし(指さしの絵と同じ会話で続けて頼んだ) |
| 依頼文 | 下のとおり |
| 背景を消したモデル | `us.stability.stable-image-remove-background-v1:0`(`adopt-pose deepseek think` で消し、余白を切りそろえた) |

依頼文:

> 同じキャラクターが、考え込んでいるポーズを描いてください。斜め上を見上げ、口を閉じ、鉛筆を持った手をあごに当てています。もう片方の手に無地の付箋の束を持っています。見た目、画風、余白、白一色の背景は前の絵と同じで、影、文字、吹き出しは入れないでください。

| 回 | 結果 |
|---|---|
| 1 | 上を見上げ、口を閉じ、鉛筆を持った手をあごの下に当てている。色と持ち物は正面の立ち姿と同じ。**採用** |
