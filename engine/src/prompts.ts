// プロンプトの組み立て。仕様: docs/03-engine/prompts.md
import type { Message, Role } from '@agorawl/contract';
import { STAGE_LABELS, type Stage } from './turn-plan';

const ROLE_LABELS: Record<Role, string> = {
  pro: '賛成',
  con: '反対',
  moderator: '司会',
};

const STAGE_INSTRUCTIONS: Record<Stage, string> = {
  opening: '自分の立場の主張を、根拠とともに2〜3点示してください。',
  rebuttal: '相手の立論の弱点や矛盾を指摘してください。',
  counter: '相手の直前の反論に答え、自分の主張を補強してください。',
  summary: '議論全体を総括してください。',
};

export function buildSystemPrompt(role: Role, theme: string): string {
  if (role === 'moderator') {
    return [
      'あなたはディベートの中立な司会者です。',
      `テーマ:「${theme}」`,
      '',
      '守ること:',
      '- どちらの側にも肩入れしない。勝敗は判定しない。',
      '- 両者の主な主張、対立した論点、議論で明らかになった点を整理して総括する。',
      '- 日本語で、600字程度で述べる。',
      '- 発言の本文だけを出力する。',
    ].join('\n');
  }

  const side = ROLE_LABELS[role];
  return [
    `あなたはディベートの${side}側の討論者です。`,
    `テーマ:「${theme}」`,
    '',
    '守ること:',
    `- 最後まで${side}の立場を貫く。相手に同意して立場を変えない。`,
    '- 日本語で、400字程度で述べる。',
    '- 主張には具体的な根拠や例を添える。不確かな事実を断定しない。',
    '- 発言の本文だけを出力する(見出し、話者名、前置きは書かない)。',
  ].join('\n');
}

/**
 * 履歴の各発言の段階は、その発言のターン番号から求める。
 * 履歴にモデル名は入れない。
 */
export function buildUserMessage(params: {
  history: Pick<Message, 'turn' | 'role' | 'content'>[];
  turn: number;
  stage: Stage;
  stageOf: (turn: number) => Stage;
}): string {
  const { history, turn, stage, stageOf } = params;
  const lines =
    history.length === 0
      ? ['(まだありません)']
      : history.map(
          (m) => `[ターン${m.turn} ${ROLE_LABELS[m.role]}・${STAGE_LABELS[stageOf(m.turn)]}] ${m.content}`,
        );

  return [
    'これまでの発言:',
    ...lines,
    '',
    `あなたの番です(ターン${turn}、${STAGE_LABELS[stage]})。`,
    STAGE_INSTRUCTIONS[stage],
  ].join('\n');
}
