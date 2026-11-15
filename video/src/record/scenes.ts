// 録る場面と、その操作。docs/06-explainer-video/README.md「画面の映像」
// 場面ごとに、動画で録るか(video)、画面の写真を撮るか(still)を選ぶ
import type { Page } from 'playwright';

export interface SceneContext {
  /** 本番の画面の URL(末尾の / なし) */
  webUrl: string;
  /** ログインのメールアドレスとパスワード */
  user: string;
  password: string;
  /** 見せる議論の ID(video/record.json) */
  debateId?: string;
  /** 作った議論の ID を残す(create の場面) */
  saveDebateId(id: string): void;
}

export interface Scene {
  id: string;
  kind: 'video' | 'still';
  /** 説明(npm run record -- list で出す) */
  title: string;
  /** ログインした状態で始めるか(login の場面は、ログインしていない状態で始める) */
  loggedIn: boolean;
  /** 見せる議論が要るか */
  needsDebate?: boolean;
  /** Bedrock の費用がかかるか(--cost を付けたときだけ録る) */
  costs?: boolean;
  run(page: Page, ctx: SceneContext): Promise<void>;
}

/** 人が打つくらいの速さで打つ */
const typeSlowly = (page: Page, selector: string, text: string) => page.locator(selector).pressSequentially(text, { delay: 90 });

/** なめらかにスクロールする(window.scrollBy を少しずつ) */
async function scrollSmoothly(page: Page, dy: number, ms: number) {
  const steps = Math.max(1, Math.round(ms / 16));
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await page.waitForTimeout(16);
  }
}

/** 要素が画面の上の方に来るまでスクロールする(写真用。動きは要らない) */
async function scrollTo(page: Page, selector: string, offset = 80) {
  await page.locator(selector).first().evaluate((el, off) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - off, behavior: 'instant' }), offset);
  await page.waitForTimeout(500);
}

const THEME = 'どっちが美味しい!';
const PRO = 'きのこの山';
const CON = 'たけのこの里';

async function fillNewDebate(page: Page) {
  await page.waitForSelector('input[placeholder^="例: 虎と熊"]');
  await page.waitForTimeout(800);
  await typeSlowly(page, 'input[placeholder^="例: 虎と熊"]', THEME);
  await typeSlowly(page, 'input[placeholder="例: 虎派"]', PRO);
  await typeSlowly(page, 'input[placeholder="例: 熊派"]', CON);
  await page.waitForTimeout(600);
}

export const SCENES: Scene[] = [
  {
    id: 'cover',
    kind: 'video',
    title: '表紙(題が出るまで)',
    loggedIn: false,
    async run(page, { webUrl }) {
      await page.goto(`${webUrl}/`);
      await page.waitForTimeout(4000);
    },
  },
  {
    id: 'login',
    kind: 'video',
    title: '表紙の「ログイン」→ メールアドレスとパスワードを入れる → 一覧',
    loggedIn: false,
    async run(page, { webUrl, user, password }) {
      await page.goto(`${webUrl}/`);
      await page.waitForTimeout(2500);
      await page.getByRole('button', { name: 'ログイン' }).click();
      await page.waitForURL((u) => !u.href.startsWith(webUrl), { timeout: 15000 });
      await page.waitForTimeout(800);
      await typeSlowly(page, 'input[name="username"]:visible', user);
      await typeSlowly(page, 'input[name="password"]:visible', password);
      await page.waitForTimeout(500);
      await page.locator('input[name="signInSubmitButton"]:visible').click();
      await page.waitForURL((u) => u.href.startsWith(webUrl), { timeout: 15000 });
      await page.waitForSelector('.debate-card');
      await page.waitForTimeout(2500);
    },
  },
  {
    id: 'list',
    kind: 'video',
    title: '議論の一覧(少しスクロール)',
    loggedIn: true,
    async run(page, { webUrl }) {
      await page.goto(`${webUrl}/`);
      await page.waitForSelector('.debate-card');
      await page.waitForTimeout(1500);
      await scrollSmoothly(page, 500, 2500);
      await page.waitForTimeout(1500);
    },
  },
  {
    id: 'new-form',
    kind: 'video',
    title: '作成の画面: テーマと立場を入れ、先攻の AI を選ぶ窓を開いて閉じる(作らない)',
    loggedIn: true,
    async run(page, { webUrl }) {
      await page.goto(`${webUrl}/new`);
      await fillNewDebate(page);
      await page.getByRole('button', { name: '先攻のAIを選ぶ' }).click();
      await page.waitForTimeout(2500);
      await scrollSmoothly(page, 400, 2000);
      await page.waitForTimeout(1500);
      await page.locator('.picker-close').click();
      await page.waitForTimeout(1500);
    },
  },
  {
    id: 'create',
    kind: 'video',
    title: '議論を本当に作る: 入力 → 議論を始める → カットイン → 発言が届く(Bedrock の費用がかかる)',
    loggedIn: true,
    costs: true,
    async run(page, ctx) {
      await page.goto(`${ctx.webUrl}/new`);
      await fillNewDebate(page);
      await page.getByRole('button', { name: '議論を始める' }).click();
      await page.waitForURL(/\/debates\//, { timeout: 30000 });
      ctx.saveDebateId(decodeURIComponent(page.url().split('/debates/')[1].split(/[?#]/)[0]));
      await page.waitForTimeout(3500);
      await page.getByRole('button', { name: '議論を見る' }).click();
      // 発言が3つ届くまで(長くても4分)録る
      await page.waitForFunction(() => document.querySelectorAll('ol.speeches > li').length >= 3, null, { timeout: 240000 }).catch(() => {});
      await page.waitForTimeout(3000);
    },
  },
  {
    id: 'debate-view',
    kind: 'video',
    title: '終わった議論の画面を、上から順にスクロール',
    loggedIn: true,
    needsDebate: true,
    async run(page, { webUrl, debateId }) {
      await page.goto(`${webUrl}/debates/${encodeURIComponent(debateId!)}`);
      await page.waitForSelector('ol.speeches > li');
      // 開いたときのカットインを閉じる
      await page.getByRole('button', { name: '議論を見る' }).click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await scrollSmoothly(page, 1600, 9000);
      await page.waitForTimeout(1000);
    },
  },
  {
    id: 'source',
    kind: 'video',
    title: '発言の中の資料の番号を押し、資料の窓を開く',
    loggedIn: true,
    needsDebate: true,
    async run(page, { webUrl, debateId }) {
      await page.goto(`${webUrl}/debates/${encodeURIComponent(debateId!)}`);
      await page.waitForSelector('ol.speeches > li');
      await page.getByRole('button', { name: '議論を見る' }).click({ timeout: 5000 }).catch(() => {});
      const cite = page.locator('.speech-body .cite, .speech-body sup button, .speech-body button').first();
      await cite.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1500);
      await cite.click();
      await page.waitForTimeout(4000);
    },
  },
  {
    id: 'result',
    kind: 'still',
    title: '結果の節(勝ち負けと票)',
    loggedIn: true,
    needsDebate: true,
    async run(page, { webUrl, debateId }) {
      await page.goto(`${webUrl}/debates/${encodeURIComponent(debateId!)}`);
      await page.waitForSelector('ol.speeches > li');
      await page.getByRole('button', { name: '議論を見る' }).click({ timeout: 5000 }).catch(() => {});
      await scrollTo(page, '#result, .result');
    },
  },
  {
    id: 'verdict',
    kind: 'still',
    title: '判定の内訳(審判3人のカード)',
    loggedIn: true,
    needsDebate: true,
    async run(page, { webUrl, debateId }) {
      await page.goto(`${webUrl}/debates/${encodeURIComponent(debateId!)}`);
      await page.waitForSelector('ol.speeches > li');
      await page.getByRole('button', { name: '議論を見る' }).click({ timeout: 5000 }).catch(() => {});
      await scrollTo(page, '.judge-card, .verdict');
    },
  },
];
