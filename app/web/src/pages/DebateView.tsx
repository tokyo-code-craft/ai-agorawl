// 議論の画面。先攻を左、後攻を右に並べ、届いた発言を下に足す。仕様: docs/04-app/README.md「議論の画面」
import { useEffect, useMemo, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { useServices } from '../context';
import { endReasonLabel, formatDateTime, speakerLabel, statusLabel, winnerLabel } from '../logic';
import { useDebateStream } from '../useDebateStream';

export function DebateView() {
  const { debateId = '' } = useParams();
  const { api, auth, config } = useServices();
  const deps = useMemo(() => ({ api, auth, webSocketUrl: config.webSocketUrl }), [api, auth, config.webSocketUrl]);
  const { debate, messages, live, error } = useDebateStream(debateId, deps);
  const bottom = useRef<HTMLDivElement>(null);

  // 新しい発言が届いたら、下までスクロールする
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  if (error && !debate) {
    return (
      <main className="page">
        <p className="error">{error}</p>
        <Link to="/">一覧へ戻る</Link>
      </main>
    );
  }
  if (!debate) return <main className="page muted">読み込み中…</main>;

  const running = debate.status === 'running';
  const result = winnerLabel({ ...debate, winner: debate.verdict?.winner });

  return (
    <main className="page">
      <div className="debate-head">
        <Link to="/" className="back">
          ← 一覧へ
        </Link>
        <h1>{debate.theme}</h1>
        <div className="debate-card-positions">
          <span className="side pro">先攻 {debate.positions.pro}</span>
          <span className="vs">対</span>
          <span className="side con">後攻 {debate.positions.con}</span>
        </div>
        <div className="debate-card-meta">
          <span className={`status ${debate.status}`}>{statusLabel(debate.status)}</span>
          <span>
            {messages.filter((m) => m.role === 'pro' || m.role === 'con').length} / {debate.maxTurns}ターン
          </span>
          <span className="date">{formatDateTime(debate.createdAt)}</span>
          {running && <span className={`live ${live ? 'on' : 'off'}`}>{live ? '● 接続中' : '○ 再接続中…'}</span>}
        </div>
      </div>

      <ol className="speeches">
        {messages.map((m) => (
          <li key={m.turn} className={`speech ${m.role}`}>
            {/* 人格のイラストを置く場所(docs/05-persona-illustration) */}
            <div className="avatar" aria-hidden="true" />
            <div className="bubble">
              <div className="speech-head">
                <span className="turn">ターン{m.turn}</span>
                <span className="speaker">{speakerLabel(m.role, debate.positions)}</span>
                {m.conceded && <span className="mark">投了</span>}
                {m.exhausted && <span className="mark">引き分け</span>}
              </div>
              <div className="speech-body">{m.content}</div>
              {m.citations?.length ? <div className="citations">引用: {m.citations.map((n) => `[${n}]`).join(' ')}</div> : null}
            </div>
          </li>
        ))}
      </ol>

      {running ? (
        <p className="waiting">議論中です。次の発言を待っています…</p>
      ) : (
        <section className="result">
          <h2>{debate.status === 'failed' ? '議論は途中で止まりました' : '議論が終わりました'}</h2>
          {debate.endReason && <p>終了理由: {endReasonLabel(debate.endReason)}</p>}
          {result && <p className="winner big">{result}</p>}
          {debate.status === 'done' && debate.endReason === 'maxTurns' && !debate.verdict && <p className="muted">判定を待っています…</p>}
        </section>
      )}
      {error && <p className="error">{error}</p>}
      <div ref={bottom} />
    </main>
  );
}
