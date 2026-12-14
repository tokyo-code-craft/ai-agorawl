// 審判を同時に呼び、上限で断られたら全員を予備のモデルに替えて呼び直す。
// 仕様: docs/03-engine/README.md「審判の予備のモデル」
import type { Judge } from '@agorawl/contract';

export async function judgeAll<T>(judges: Judge[], fallbackModelId: string, call: (judge: Judge) => Promise<T>): Promise<T[]> {
  // すべての結果を待つ。先にほかの失敗が返っても、上限で断られたことを見落とさないため
  const results = await Promise.allSettled(judges.map(call));
  const failures = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
  if (failures.length === 0) return results.map((r) => (r as PromiseFulfilledResult<T>).value);

  const throttled = failures.find(isThrottled);
  if (!throttled || judges.every((j) => j.modelId === fallbackModelId)) throw throttled ?? failures[0];
  console.log(JSON.stringify({ judgeFallback: { from: judges.map((j) => j.modelId), to: fallbackModelId, reason: String(throttled) } }));
  return Promise.all(judges.map((j) => call({ ...j, modelId: fallbackModelId })));
}

/** Bedrock の上限(1日や1分あたりのトークン数など)で断られた */
function isThrottled(err: unknown): boolean {
  return err instanceof Error && err.name === 'ThrottlingException';
}
