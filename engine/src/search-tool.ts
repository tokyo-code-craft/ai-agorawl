// 討論者に渡す検索の道具。Bedrock と Azure の呼び出しで共通。
// 仕様: docs/03-engine/README.md「Web検索と資料一覧」「Azure のモデルの呼び出し」

export const SEARCH_TOOL_NAME = 'search';

export const SEARCH_TOOL_DESCRIPTION =
  'Webを検索して、議論の根拠になる事実を出典付きで調べる。結果は資料一覧に番号付きで追加され、相手と審判も読む。1ターン3回まで。';

export const SEARCH_TOOL_PARAMETERS = {
  type: 'object',
  properties: { query: { type: 'string', description: '調べたい内容(日本語)' } },
  required: ['query'],
};

const SEARCH_LIMIT_MESSAGE = '検索の上限(1ターン3回)に達しました。これまでの資料で発言してください。';

/**
 * 検索の依頼に答える関数を作る。maxSearches 回までは onSearch で調べ、
 * それを超えたら上限に達したことを、検索語が空なら空であることを返す。
 */
export function createSearchResponder(
  maxSearches: number,
  onSearch: (query: string) => Promise<string>,
): (query: string) => Promise<string> {
  let searches = 0;
  return async (query) => {
    if (searches >= maxSearches) return SEARCH_LIMIT_MESSAGE;
    if (!query) return '検索語が空です。';
    searches++;
    return onSearch(query);
  };
}
