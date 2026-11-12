// 議論の一覧(新しい順。下まで読むと続きを読む)。仕様: docs/04-app/README.md「画面の一覧」
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { DebateSummary } from '@agorawl/api/types';
import { useServices } from '../context';
import { formatDateTime, statusLabel, winnerLabel } from '../logic';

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
      <div className="page-head">
        <h1>議論の一覧</h1>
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
              <div className="debate-card-positions">
                <span className="side pro">{d.positions.pro}</span>
                <span className="vs">対</span>
                <span className="side con">{d.positions.con}</span>
              </div>
              <div className="debate-card-meta">
                <span className={`status ${d.status}`}>{statusLabel(d.status)}</span>
                {winnerLabel(d) && <span className="winner">{winnerLabel(d)}</span>}
                <span className="date">{formatDateTime(d.createdAt)}</span>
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
    </main>
  );
}
