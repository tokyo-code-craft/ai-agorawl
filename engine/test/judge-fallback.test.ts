import { describe, expect, it } from 'vitest';
import type { Judge } from '@agorawl/contract';
import { judgeAll } from '../src/judge-fallback';

const JUDGES: Judge[] = [
  { modelId: 'main', viewpoint: 'logic' },
  { modelId: 'main', viewpoint: 'evidence' },
  { modelId: 'main', viewpoint: 'exchange' },
];
const named = (name: string) => Object.assign(new Error(name), { name });
const throttling = () => named('ThrottlingException');

/** 呼ばれた順に残し、fail がエラーを返せばそれで失敗する */
function recorder(fail: (j: Judge) => Error | undefined) {
  const calls: string[] = [];
  const call = async (j: Judge) => {
    calls.push(`${j.modelId}:${j.viewpoint}`);
    const err = fail(j);
    if (err) throw err;
    return `${j.modelId}:${j.viewpoint}`;
  };
  return { calls, call };
}

describe('judgeAll', () => {
  it('失敗がなければ、予備のモデルを呼ばない', async () => {
    const { calls, call } = recorder(() => undefined);
    expect(await judgeAll(JUDGES, 'spare', call)).toEqual(['main:logic', 'main:evidence', 'main:exchange']);
    expect(calls).toHaveLength(3);
  });

  it('1人でも上限で断られたら、観点はそのままで全員を予備のモデルに替える', async () => {
    const { call } = recorder((j) => (j.modelId === 'main' && j.viewpoint === 'evidence' ? throttling() : undefined));
    expect(await judgeAll(JUDGES, 'spare', call)).toEqual(['spare:logic', 'spare:evidence', 'spare:exchange']);
  });

  it('ほかの失敗と上限が混ざっていても、予備のモデルに替える', async () => {
    const { call } = recorder((j) =>
      j.modelId !== 'main' ? undefined : j.viewpoint === 'logic' ? named('OutputFormatError') : throttling(),
    );
    expect(await judgeAll(JUDGES, 'spare', call)).toEqual(['spare:logic', 'spare:evidence', 'spare:exchange']);
  });

  it('上限以外の失敗では替えず、そのまま投げる', async () => {
    const { calls, call } = recorder((j) => (j.viewpoint === 'logic' ? named('OutputFormatError') : undefined));
    await expect(judgeAll(JUDGES, 'spare', call)).rejects.toThrow('OutputFormatError');
    expect(calls).toHaveLength(3);
  });

  it('予備のモデルも上限で断られたら、そのエラーを投げる', async () => {
    const { calls, call } = recorder(throttling);
    await expect(judgeAll(JUDGES, 'spare', call)).rejects.toMatchObject({ name: 'ThrottlingException' });
    expect(calls).toHaveLength(6);
  });

  it('はじめから予備と同じモデルなら、呼び直さない', async () => {
    const { calls, call } = recorder(throttling);
    await expect(judgeAll(JUDGES, 'main', call)).rejects.toMatchObject({ name: 'ThrottlingException' });
    expect(calls).toHaveLength(3);
  });
});
