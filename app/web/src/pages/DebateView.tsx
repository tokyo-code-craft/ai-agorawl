// 議論の画面。先攻を左、後攻を右に並べ、届いた発言を下に足す。仕様: docs/04-app/README.md「議論の画面」
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DebaterNotes } from '@agorawl/contract';
import { Link, useParams } from 'react-router';
import { useServices } from '../context';
import { Avatar } from '../components/Avatar';
import { CutIn, useCutIn } from '../components/CutIn';
import { JumpButtons } from '../components/JumpButtons';
import { collectSources, endReasonLabel, formatDateTime, participantModel, positionsOf, scrollBehavior, speakerLabel, stageLabel, statusLabel, winnerLabel } from '../logic';
import { useDebateStream } from '../useDebateStream';
import { claimStatusLabel, ID_LEGEND, rebuttalStatusLabel } from '../verdict';
import { Citations, SourcesSection, TextWithCitations } from './Sources';
import { Clamp, VerdictSection } from './VerdictSection';

export function DebateView() {
  const { debateId = '' } = useParams();
  const { api, auth, config } = useServices();
  const deps = useMemo(() => ({ api, auth, webSocketUrl: config.webSocketUrl }), [api, auth, config.webSocketUrl]);
  const { debate, messages, live, error } = useDebateStream(debateId, deps);
  const cutIn = useCutIn(debateId, debate, Boolean(error && !debate));
  const bottom = useRef<HTMLDivElement>(null);
  const sources = useMemo(() => collectSources(messages), [messages]);
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);
  // 作戦メモを開いている発言のターン
  const [openNotes, setOpenNotes] = useState<Set<number>>(new Set());
  const toggleNotes = (turn: number) =>
    setOpenNotes((cur) => {
      const next = new Set(cur);
      if (next.has(turn)) next.delete(turn);
      else next.add(turn);
      return next;
    });

  // 進行中は、新しい発言が届いたら下までスクロールする(終わった議論は上から読めるようにする)
  useEffect(() => {
    if (debate?.status === 'running') bottom.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'end' });
  }, [messages.length, debate?.status]);

  if (error && !debate) {
    return (
      <main className="page">
        <p className="error">{error}</p>
        <Link to="/">一覧へ戻る</Link>
      </main>
    );
  }
  // 読み込み中も、カットインの覆いを先に出す
  const cutInView = <CutIn phase={cutIn.phase} pictures={cutIn.pictures} positions={debate ? positionsOf(debate) : null} onSkip={cutIn.skip} />;
  if (!debate)
    return (
      <main className="page muted">
        読み込み中…
        {cutInView}
      </main>
    );

  const running = debate.status === 'running';
  const positions = positionsOf(debate);
  const result = winnerLabel({ ...debate, positions, winner: debate.verdict?.winner });

  return (
    <main className="page">
      <Link to="/" className="back">
        ← 一覧へ
      </Link>
      <div className="debate-head">
        <h1 className="debate-title">{debate.theme}</h1>
        <div className="matchup">
          <div className="matchup-slot pro">
            <Avatar modelId={participantModel(debate, 'pro')} role="pro" />
            <div className="matchup-side pro">
              <span className="matchup-role">先攻</span>
              <span className="matchup-name">{positions.pro}</span>
            </div>
          </div>
          <span className="matchup-vs">VS</span>
          <div className="matchup-slot con">
            <div className="matchup-side con">
              <span className="matchup-role">後攻</span>
              <span className="matchup-name">{positions.con}</span>
            </div>
            <Avatar modelId={participantModel(debate, 'con')} role="con" />
          </div>
        </div>
        <div className="head-chips">
          <span className={`chip status ${debate.status}`}>{statusLabel(debate.status)}</span>
          <span className="chip">
            {messages.filter((m) => m.role === 'pro' || m.role === 'con').length} / {debate.maxTurns}ターン
          </span>
          <span className="chip">{formatDateTime(debate.createdAt)}</span>
          {running && <span className={`chip live ${live ? 'on' : 'off'}`}>{live ? '● 接続中' : '○ 再接続中…'}</span>}
        </div>
      </div>

      <ol className="speeches">
        {messages.map((m) => (
          <li key={m.turn} className={`speech ${m.role}`}>
            <Avatar modelId={m.modelId} role={m.role} />
            <div className="bubble">
              <div className="speech-head">
                <span className="turn-label">
                  ターン{m.turn}・{stageLabel(m)}
                </span>
                <span className="speaker">{speakerLabel(m.role, positions)}</span>
                {m.conceded && <span className="mark">投了</span>}
                {m.exhausted && <span className="mark">引き分け</span>}
              </div>
              <div className="speech-body">
                <TextWithCitations text={m.content} sources={sourceById} positions={positions} />
              </div>
              {m.citations?.length ? (
                <Citations citations={m.citations} invalid={m.invalidCitations ?? []} sources={sourceById} positions={positions} />
              ) : null}
              {/* 作戦メモは議論の終了後だけ(進行中はAPIも返さない) */}
              {!running && m.notes && (
                <>
                  <button type="button" className="button small notes-toggle" onClick={() => toggleNotes(m.turn)}>
                    {openNotes.has(m.turn) ? '作戦メモを閉じる' : '作戦メモ'}
                  </button>
                  {openNotes.has(m.turn) && <NotesView notes={m.notes} />}
                </>
              )}
            </div>
          </li>
        ))}
      </ol>

      <SourcesSection sources={sources} positions={positions} />

      {running ? (
        <p className="waiting">議論中です。次の発言を待っています…</p>
      ) : (
        <section className="result">
          <h2>{debate.status === 'failed' ? '議論は途中で止まりました' : '議論が終わりました'}</h2>
          {debate.endReason && <p>終了理由: {endReasonLabel(debate.endReason)}</p>}
          {/* 判定がある議論は、勝者を判定の節で出す */}
          {result && !debate.verdict && <p className="winner big">{result}</p>}
          {debate.status === 'done' && debate.endReason === 'maxTurns' && !debate.verdict && <p className="muted">判定を待っています…</p>}
        </section>
      )}
      {!running && debate.verdict && debate.verdict.judgments.length > 0 && (
        <VerdictSection verdict={debate.verdict} positions={positions} messages={messages} sources={sourceById} />
      )}
      {error && <p className="error">{error}</p>}
      <div ref={bottom} />

      {/* どの位置からでも移れるボタン(docs/04-app/README.md「議論の画面」の「移動のボタン」) */}
      <JumpButtons
        targets={[
          { label: '↑ 先頭へ', to: 'top' },
          ...(debate.verdict && debate.verdict.judgments.length > 0 && !running ? [{ label: '判定へ ↓', to: 'verdict', primary: true }] : []),
        ]}
      />
      {cutInView}
    </main>
  );
}

/** その発言の時点の作戦メモ(主張一覧と反論一覧) */
function NotesView({ notes }: { notes: DebaterNotes }) {
  return (
    <div className="notes">
      <p className="muted small">{ID_LEGEND}</p>
      <div className="notes-title">主張</div>
      <ul>
        {notes.claims.map((c) => (
          <li key={c.id}>
            <span className="id">{c.id}</span> <span className="num">{c.score}点</span> <span className="status-cell">{claimStatusLabel(c.status)}</span>{' '}
            <Clamp text={c.text} />
          </li>
        ))}
      </ul>
      <div className="notes-title">反論</div>
      {notes.rebuttals.length === 0 ? (
        <p className="muted small">なし</p>
      ) : (
        <ul>
          {notes.rebuttals.map((r) => (
            <li key={r.id}>
              <span className="id">{r.id}</span> <span className="num">{r.score}点</span>{' '}
              <span className="status-cell">{rebuttalStatusLabel(r.status)}</span> <Clamp text={`${r.text}(対象: ${r.target})`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
