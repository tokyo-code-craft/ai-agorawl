// 議論の一覧(新しい順。下まで読むと続きを読む)。仕様: docs/04-app/README.md「画面の一覧」
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { DebateSummary } from '@agorawl/api/types';
import { useServices } from '../context';
import { Avatar } from '../components/Avatar';
import { JumpButtons } from '../components/JumpButtons';
import { formatDateTime, participantModel, positionsOf, statusLabel } from '../logic';

export function DebateList() {
  const { api } = useServices();
  const [items, setItems] = useState<DebateSummary[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMore = useCallback(async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    try {
      const res = await api.listDebates(cursor);
      setItems((cur) => [...cur, ...res.items.filter((i) => !cur.some((c) => c.debateId === i.debateId))]);
      setCursor(res.nextCursor);
      setHasMore(Boolean(res.nextCursor));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [api, cursor, hasMore, loading]);

  useEffect(() => {
    void loadMore();
    // 最初の1回だけ読む。続きは「もっと見る」で読む
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="page">
      <div className="page-head sticky">
        <h1>
          議論の一覧 <span className="count">{items.length}件{hasMore ? '(続きあり)' : ''}</span>
        </h1>
        <Link className="button primary" to="/new">
          議論を始める
        </Link>
      </div>
      {error && <p className="error">{error}</p>}
      <ul className="debate-list">
        {items.map((d) => (
          <li key={d.debateId}>
            <Link to={`/debates/${d.debateId}`} className="debate-card">
              <div className="debate-card-theme">{d.theme}</div>
              <div className="matchup compact">
                <div className="matchup-slot pro">
                  <Avatar modelId={participantModel(d, 'pro')} role="pro" />
                  <div className="matchup-side pro">
                    <span className="matchup-role">先攻</span>
                    <span className="matchup-name">{positionsOf(d).pro}</span>
                  </div>
                </div>
                <span className="matchup-vs">VS</span>
                <div className="matchup-slot con">
                  <div className="matchup-side con">
                    <span className="matchup-role">後攻</span>
                    <span className="matchup-name">{positionsOf(d).con}</span>
                  </div>
                  <Avatar modelId={participantModel(d, 'con')} role="con" />
                </div>
              </div>
              <div className="head-chips">
                <span className={`chip status ${d.status}`}>{statusLabel(d.status)}</span>
                <span className="chip">{formatDateTime(d.createdAt)}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {!loading && items.length === 0 && !error && <p className="muted">まだ議論がありません。</p>}
      {hasMore && (
        <button className="button" onClick={() => void loadMore()} disabled={loading}>
          {loading ? '読み込み中…' : 'もっと見る'}
        </button>
      )}
      <JumpButtons
        targets={[
          { label: '先頭へ', to: 'top', arrow: 'up' },
          { label: '一番下へ', to: 'bottom', arrow: 'down', arrowAfter: true },
        ]}
      />
    </main>
  );
}
