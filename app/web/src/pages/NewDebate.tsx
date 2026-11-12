// 議論の作成。仕様: docs/04-app/README.md「画面の一覧」
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../api';
import { useServices } from '../context';
import { DEFAULT_TURNS, TURN_OPTIONS } from '../logic';

export function NewDebate() {
  const { api } = useServices();
  const navigate = useNavigate();
  const [theme, setTheme] = useState('');
  const [pro, setPro] = useState('');
  const [con, setCon] = useState('');
  const [maxTurns, setMaxTurns] = useState(DEFAULT_TURNS);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setErrors([]);
    try {
      const { debateId } = await api.createDebate({ theme, positions: { pro, con }, maxTurns });
      navigate(`/debates/${debateId}`);
    } catch (err) {
      // 検証の違反は、APIの errors をそのまま見せる
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message]);
      setSending(false);
    }
  };

  return (
    <main className="page narrow">
      <h1>議論を始める</h1>
      <form className="form" onSubmit={(e) => void submit(e)}>
        <label>
          テーマ
          <input value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="例: 虎と熊は戦ったらどちらが強いか" maxLength={200} required />
        </label>
        <div className="form-row">
          <label>
            先攻の立場
            <input value={pro} onChange={(e) => setPro(e.target.value)} placeholder="例: 虎派" maxLength={50} required />
          </label>
          <label>
            後攻の立場
            <input value={con} onChange={(e) => setCon(e.target.value)} placeholder="例: 熊派" maxLength={50} required />
          </label>
        </div>
        <label>
          ターン数(先攻と後攻の発言の合計)
          <select value={maxTurns} onChange={(e) => setMaxTurns(Number(e.target.value))}>
            {TURN_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}ターン(各側{n / 2}回)
              </option>
            ))}
          </select>
        </label>
        {errors.length > 0 && (
          <ul className="error">
            {errors.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
        <button className="button primary" type="submit" disabled={sending}>
          {sending ? '作成中…' : '議論を始める'}
        </button>
      </form>
    </main>
  );
}
