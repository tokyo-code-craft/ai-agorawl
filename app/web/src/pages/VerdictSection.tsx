// 判定の節(多数決の結果、審判ごとのカード、項目ごとの点数)。仕様: docs/04-app/README.md「判定の節」
import { useState } from 'react';
import { CRITERIA, type DebaterRole, type Message, type Positions, type Source, type Verdict } from '@agorawl/contract';
import { TextWithCitations } from './Sources';
import { CRITERION_LABELS, ID_LEGEND, itemRows, judgeName, majorityText, sideWinner } from '../verdict';

export function VerdictSection({
  verdict,
  positions,
  messages,
  sources,
}: {
  verdict: Verdict;
  positions: Positions;
  messages: Message[];
  /** 理由の文の資料の番号を押したときに出す資料 */
  sources: Map<number, Source>;
}) {
  const { judgments } = verdict;
  return (
    <section className="verdict" id="verdict">
      <h2>判定</h2>
      <p className="winner big">{majorityText(verdict, positions)}</p>

      <div className="judges">
        {judgments.map((j, i) => (
          <article key={j.modelId + i} className="judge-card">
            <h3>{judgeName(i, j.modelId)}</h3>
            <p className="judge-winner">{sideWinner(j.winner, positions)}</p>
            {(['pro', 'con'] as const).map((role) => (
              <div key={role} className={`judge-side ${role}`}>
                <div className="judge-side-head">
                  <span className="speaker">{positions[role]}</span>
                  <span className="total">{j[role].total}点</span>
                </div>
                <div className="criteria">
                  {CRITERIA.map((c) => (
                    <span key={c}>
                      {CRITERION_LABELS[c]} {j[role].scores[c]}
                    </span>
                  ))}
                </div>
                <p className="reason">
                  <TextWithCitations text={j[role].reason} sources={sources} positions={positions} />
                </p>
              </div>
            ))}
          </article>
        ))}
      </div>

      {(['pro', 'con'] as const).map((role) => (
        <ItemTable key={role} role={role} positions={positions} messages={messages} verdict={verdict} />
      ))}
    </section>
  );
}

function ItemTable({ role, positions, messages, verdict }: { role: DebaterRole; positions: Positions; messages: Message[]; verdict: Verdict }) {
  const rows = itemRows(messages, role, verdict.judgments);
  if (rows.length === 0) return null;
  return (
    <div className="items">
      <h3 className={`items-head ${role}`}>{positions[role]}の主張と反論</h3>
      <p className="muted small">{ID_LEGEND}点数は0〜10。討論者は自分で見込みを付け、審判は項目のIDと内容だけを見て付ける。「-」は審判に渡していない項目(最後の発言で初めて足した反論)。</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>種類・ID</th>
              <th>内容</th>
              <th>討論者</th>
              {verdict.judgments.map((_, i) => (
                <th key={i}>審判{i + 1}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="id">
                  {r.kind === 'claim' ? '主張' : '反論'} {r.id}
                </td>
                <td>
                  <Clamp text={r.target ? `${r.text}(対象: ${r.target})` : r.text} />
                </td>
                <td className="num">{r.score}</td>
                {r.judgeScores.map((s, i) => (
                  <td key={i} className="num">
                    {s}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* スマートフォンの幅では、表の代わりに1件ずつのカードにする(docs/04-app/README.md「判定の節」) */}
      <ul className="item-cards">
        {rows.map((r) => (
          <li key={r.id} className="item-card">
            <div className="item-card-head">
              <span className="id">
                {r.kind === 'claim' ? '主張' : '反論'} {r.id}
              </span>
              <span className="item-card-scores">
                討論者 {r.score} / 審判 {r.judgeScores.join('・')}
              </span>
            </div>
            <Clamp text={r.target ? `${r.text}(対象: ${r.target})` : r.text} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 長い内容は2行で切り、押すと全文を開く */
export function Clamp({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button type="button" className={`clamp ${open ? 'open' : ''}`} onClick={() => setOpen((o) => !o)} title={open ? '閉じる' : '全文を開く'}>
      {text}
    </button>
  );
}
