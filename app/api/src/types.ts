// HTTP APIのリクエストと応答の形。SPA(app/web)もこの型を使う。仕様: docs/04-app/README.md「HTTP API」
import type { Debate, DebaterRole, Message, Positions } from '@agorawl/contract';

/** POST /debates の本文 */
export interface CreateDebateRequest {
  theme: string;
  positions: Positions;
  /** 省略時は DEFAULT_MAX_TURNS */
  maxTurns?: number;
  /** 先攻と後攻の討論者のモデルID。省略した側は既定のモデル。選べるモデル(GET /models)にないものは400 */
  models?: Partial<Record<DebaterRole, string>>;
}

/** 議論の作成で選べる討論者のモデル */
export interface ModelOption {
  modelId: string;
  /** 表示用の名前 */
  name: string;
  /** 特徴(画面に出す1行) */
  feature: string;
}

/** GET /models の応答 */
export interface ListModelsResponse {
  models: ModelOption[];
  /** 先攻と後攻の既定のモデルID */
  defaults: Record<DebaterRole, string>;
}

/** POST /debates の応答(201) */
export interface CreateDebateResponse {
  debateId: string;
}

/** GET /debates の一覧の1件 */
export interface DebateSummary {
  debateId: string;
  theme: string;
  positions: Positions;
  /** 先攻と後攻のモデル(一覧に討論者のアイコンを出すため) */
  participants: Debate['participants'];
  status: Debate['status'];
  maxTurns: number;
  createdAt: string;
  endReason?: Debate['endReason'];
  concededBy?: DebaterRole;
  /** 判定の多数決の勝者(判定があるときのみ) */
  winner?: DebaterRole | 'draw';
}

/** GET /debates の応答 */
export interface ListDebatesResponse {
  items: DebateSummary[];
  /** 続きがあるときのみ。次の呼び出しの cursor にそのまま渡す */
  nextCursor?: string;
}

/** GET /debates/{debateId} の応答。議論が running の間、発言は notes を持たない */
export interface GetDebateResponse {
  debate: Omit<Debate, 'listKey'>;
  messages: Message[];
}

/** エラーの応答(400・404・500) */
export interface ErrorResponse {
  message: string;
  /** 検証の違反の一覧(400のときのみ) */
  errors?: string[];
}

/** POST /debates で maxTurns を省略したときのターン数 */
export const DEFAULT_MAX_TURNS = 10;

/** HTTP APIで作れる議論のターン数の上限。11ターン以上は開発用CLIでだけ作れる */
export const API_MAX_TURNS = 10;

/** GET /debates の limit の既定値と上限 */
export const LIST_LIMIT = { default: 20, max: 50 } as const;
