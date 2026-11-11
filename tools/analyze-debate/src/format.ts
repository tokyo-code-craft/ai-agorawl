// 指標の表示(Markdownの表)。2件以上の議論は、列を横に並べて比べる。
import { CRITERIA, type DebaterRole } from '@agorawl/contract';
import type { DebateMetrics, SideMetrics } from './metrics';

const SIDES: DebaterRole[] = ['pro', 'con'];
const SIDE_LABELS: Record<DebaterRole, string> = { pro: '先攻', con: '後攻' };
const END_REASON_LABELS = { maxTurns: '最大ターン数', conceded: '投了', exhausted: '引き分け(攻め手が尽きた)' } as const;

export function formatReport(debates: DebateMetrics[]): string {
  return [formatOverview(debates), '', formatClaims(debates)].join('\n');
}

function formatOverview(debates: DebateMetrics[]): string {
  const rows: [string, ...string[]][] = [
    ['議論ID', ...debates.map((d) => `\`${d.debateId}\``)],
    ['テーマ', ...debates.map((d) => d.theme)],
    ['立場', ...debates.map((d) => `先攻「${d.positions.pro}」/ 後攻「${d.positions.con}」`)],
    ['ターン数', ...debates.map((d) => String(d.turns))],
    [
      '終了理由',
      ...debates.map((d) => {
        if (!d.endReason) return '(実行中か失敗)';
        const label = END_REASON_LABELS[d.endReason];
        return d.concededBy ? `${label}(${SIDE_LABELS[d.concededBy]})` : label;
      }),
    ],
    [
      '判定',
      ...debates.map((d) =>
        d.judgments.length === 0
          ? '(なし)'
          : d.judgments
              .map((j) => {
                const side = (r: DebaterRole) =>
                  `${SIDE_LABELS[r]}${j[r].total}(${CRITERIA.map((k) => `${k} ${j[r].scores[k]}`).join('、')})`;
                const winner = j.winner === 'draw' ? '引き分け' : `${SIDE_LABELS[j.winner]}の勝ち`;
                return `${winner}: ${side('pro')} / ${side('con')}`;
              })
              .join('<br>'),
      ),
    ],
  ];
  return ['## 議論の概要', '', ...table(['', ...debates.map((_, i) => `議論${i + 1}`)], rows)].join('\n');
}

function formatClaims(debates: DebateMetrics[]): string {
  const columns = debates.flatMap((d, i) => SIDES.map((role) => ({ label: `議論${i + 1} ${SIDE_LABELS[role]}`, m: d.sides[role] })));
  const row = (label: string, value: (m: SideMetrics) => string): [string, ...string[]] => [
    label,
    ...columns.map((c) => (c.m ? value(c.m) : '-')),
  ];
  const rows = [
    row('自分の発言の数', (m) => String(m.turns)),
    row('立論の主張', (m) => String(m.openingClaims)),
    row('途中で足した主張', (m) => String(m.addedClaimIds.length)),
    row('うち「相手」を含む', (m) => {
      const ids = m.addedClaimsMentioningOpponent;
      return ids.length === 0 ? '0' : `${ids.length}(${ids.join(', ')})`;
    }),
    row('最終の主張', (m) => String(m.finalClaims)),
    row('点数: 上げた / 下げた / 同じ', (m) => `${m.scoreChanges.up} / ${m.scoreChanges.down} / ${m.scoreChanges.same}`),
    row('最終の点数の分布', (m) =>
      Object.entries(m.finalScoreDistribution)
        .sort(([a], [b]) => Number(b) - Number(a))
        .map(([score, n]) => `${score}点×${n}`)
        .join('、'),
    ),
    row('捨てた主張', (m) => String(m.abandonedClaims)),
    row('守っている主張の推移', (m) => m.defendingByTurn.map((x) => x.defending).join(' ')),
  ];
  return [
    '## 作戦メモの主張',
    '',
    ...table(['', ...columns.map((c) => c.label)], rows),
    '',
    '- 「相手」を含む主張は、主張に反論の言い直しが混ざっていないかの目安(docs/03-engine/analysis.md)。',
    '- 点数の変化は、前回の自分の作戦メモと同じIDの主張どうしで比べる。',
    '- 守っている主張の推移は、自分の発言ごとの数(ターン順)。',
  ].join('\n');
}

function table(header: string[], rows: string[][]): string[] {
  const line = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
  return [line(header), line(header.map(() => '---')), ...rows.map(line)];
}
