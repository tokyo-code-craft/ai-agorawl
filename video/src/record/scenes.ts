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
  /** 録り始める前の準備(前の場面で終えた状態にする。録らない) */
  setup?(page: Page, ctx: SceneContext): Promise<void>;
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

/** 一覧を読み終えるまで待つ(議論のカードか、「まだ議論がありません。」が出るまで) */
export async function waitForList(page: Page) {
  await page.locator('.debate-card, p.muted:has-text("まだ議論がありません")').first().waitFor({ timeout: 15000 });
}

const THEME = 'きのこの山とたけのこの里はどっちが美味い?';
const PRO = 'きのこの山';
const CON = 'たけのこの里';

/** 前の場面で入れ終えた状態から始める(打たずに、すぐに入れる) */
async function fillNewDebateAtOnce(page: Page, { positions }: { positions: boolean }) {
  await page.waitForSelector('input[placeholder^="例: 虎と熊"]');
  await page.locator('input[placeholder^="例: 虎と熊"]').fill(THEME);
  if (positions) {
    await page.locator('input[placeholder="例: 虎派"]').fill(PRO);
    await page.locator('input[placeholder="例: 熊派"]').fill(CON);
  }
  await page.locator('input[placeholder^="例: 虎と熊"]').blur();
}

/** 先攻の AI を選ぶ窓を開く */
async function openProPicker(page: Page) {
  await openPicker(page, '先攻');
}

/** 先攻か後攻の AI を選ぶ窓を開く */
async function openPicker(page: Page, side: '先攻' | '後攻') {
  await page.getByRole('button', { name: `${side}のAIを選ぶ` }).click();
  await page.waitForSelector('.picker-card');
}

const PRO_MODEL = 'Mistral Large 3';
const CON_MODEL = 'Claude Opus 4.6';

/** 選ぶ窓の中の、名前で探したカード(名前の後ろに星が付くので、先頭で合わせる) */
const pickerCard = (page: Page, name: string) =>
  page.locator('.picker-card', { has: page.locator('.picker-name', { hasText: new RegExp(`^${name.replace(/\./g, '\\.')}`) }) });

/** 選ぶ窓を開き、すぐに選んで閉じる(準備用。動きは要らない) */
async function selectAtOnce(page: Page, side: '先攻' | '後攻', name: string) {
  await openPicker(page, side);
  await pickerCard(page, name).getByRole('button', { name: 'このAIにする' }).click();
  await page.locator('.picker').waitFor({ state: 'detached' });
}

/** 作成の画面を開き、テーマ・立場・先攻と後攻の AI を入れ終えた状態にする(準備用) */
async function prepareForm(page: Page, webUrl: string, { con }: { con: boolean }) {
  await page.goto(`${webUrl}/new`);
  await fillNewDebateAtOnce(page, { positions: true });
  await page.waitForSelector('.model-slot.pro button:not([disabled])');
  await selectAtOnce(page, '先攻', PRO_MODEL);
  if (con) await selectAtOnce(page, '後攻', CON_MODEL);
  await waitForImages(page);
}

/** 画面の画像(立ち絵など)を読み終えるまで待つ(準備用。読み込み途中の絵を録らない) */
async function waitForImages(page: Page) {
  await page.waitForFunction(() => [...document.querySelectorAll('img')].every((i) => i.complete));
}

/** 要素が画面の真ん中に来るまで、なめらかにスクロールする */
async function scrollIntoCenter(page: Page, selector: string, ms = 2000) {
  await page.locator(selector).first().evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await page.waitForTimeout(ms);
}

/** 要素が画面の真ん中に来るまで、すぐにスクロールする(準備用) */
async function jumpIntoCenter(page: Page, selector: string) {
  await page.locator(selector).first().evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'center' }));
  await page.waitForTimeout(300);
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
    // 表紙の題が出る動きは cover で見せたので、出し終えてから録る
    async setup(page, { webUrl }) {
      await page.goto(`${webUrl}/`);
      await page.waitForTimeout(4000);
    },
    async run(page, { webUrl, user, password }) {
      await page.waitForTimeout(1000);
      await page.getByRole('button', { name: 'ログイン' }).click();
      await page.waitForURL((u) => !u.href.startsWith(webUrl), { timeout: 15000 });
      await page.waitForTimeout(800);
      await typeSlowly(page, 'input[name="username"]:visible', user);
      await typeSlowly(page, 'input[name="password"]:visible', password);
      await page.waitForTimeout(500);
      await page.locator('input[name="signInSubmitButton"]:visible').click();
      await page.waitForURL((u) => u.href.startsWith(webUrl), { timeout: 15000 });
      await waitForList(page);
      await page.waitForTimeout(2500);
    },
  },
  {
    id: 'list',
    kind: 'video',
    title: '議論の一覧(議論があれば少しスクロール)',
    loggedIn: true,
    async setup(page, { webUrl }) {
      await page.goto(`${webUrl}/`);
      await waitForList(page);
    },
    async run(page) {
      await page.waitForTimeout(1500);
      if ((await page.locator('.debate-card').count()) > 0) await scrollSmoothly(page, 500, 2500);
      await page.waitForTimeout(1500);
    },
  },
  {
    id: 'new-form',
    kind: 'video',
    title: '一覧の「議論を始める」を押し、何も入れていない作成の画面を出す',
    loggedIn: true,
    async setup(page, { webUrl }) {
      await page.goto(`${webUrl}/`);
      await waitForList(page);
    },
    async run(page) {
      await page.waitForTimeout(1200);
      await page.getByRole('link', { name: '議論を始める' }).click();
      await page.waitForSelector('input[placeholder^="例: 虎と熊"]');
      await page.waitForTimeout(3000);
    },
  },
  {
    id: 'enter-theme',
    kind: 'video',
    title: '作成の画面で、テーマだけを入れる(作らない)',
    loggedIn: true,
    async setup(page, { webUrl }) {
      await page.goto(`${webUrl}/new`);
      await page.waitForSelector('input[placeholder^="例: 虎と熊"]');
    },
    async run(page) {
      await page.waitForTimeout(1000);
      await typeSlowly(page, 'input[placeholder^="例: 虎と熊"]', THEME);
      await page.waitForTimeout(2000);
    },
  },
  {
    id: 'enter-positions',
    kind: 'video',
    title: '作成の画面: テーマを入れた状態から、先攻と後攻の立場を入れる(作らない)',
    loggedIn: true,
    async setup(page, { webUrl }) {
      await page.goto(`${webUrl}/new`);
      await fillNewDebateAtOnce(page, { positions: false });
    },
    async run(page) {
      await page.waitForTimeout(1000);
      await typeSlowly(page, 'input[placeholder="例: 虎派"]', PRO);
      await page.waitForTimeout(300);
      await typeSlowly(page, 'input[placeholder="例: 熊派"]', CON);
      await page.waitForTimeout(2000);
    },
  },
  {
    id: 'pick-ai',
    kind: 'video',
    title: '作成の画面: 先攻の AI を選ぶ窓を開き、選べる AI をゆっくり見せる(閉じない。作らない)',
    loggedIn: true,
    async setup(page, { webUrl }) {
      await page.goto(`${webUrl}/new`);
      await fillNewDebateAtOnce(page, { positions: true });
      await waitForImages(page);
    },
    async run(page) {
      await page.waitForTimeout(1200);
      await openProPicker(page);
      await page.waitForTimeout(2500);
      await scrollSmoothly(page, 700, 4000);
      await page.waitForTimeout(2000);
    },
  },
  {
    id: 'pick-mistral',
    kind: 'video',
    title: '作成の画面: 先攻の AI を選ぶ窓で Mistral Large 3 を選び、先攻の欄に立ち絵が出る(作らない)',
    loggedIn: true,
    // 窓を開いてスクロールする動きは pick-ai で見せたので、その終わりの状態から録る
    async setup(page, { webUrl }) {
      await page.goto(`${webUrl}/new`);
      await fillNewDebateAtOnce(page, { positions: true });
      await openProPicker(page);
      await page.waitForTimeout(2500);
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(1000);
      await waitForImages(page);
    },
    async run(page) {
      await page.waitForTimeout(800);
      const card = page.locator('.picker-card', { has: page.locator('.picker-name', { hasText: 'Mistral Large 3' }) });
      await card.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      await page.waitForTimeout(2500);
      await card.getByRole('button', { name: 'このAIにする' }).click();
      await page.waitForTimeout(4000);
    },
  },
  {
    id: 'pick-opus',
    kind: 'video',
    title: '作成の画面: 後攻の AI を選ぶ窓で Claude Opus 4.6 を選び、先攻と後攻の欄を見せる(作らない)',
    loggedIn: true,
    async setup(page, { webUrl }) {
      await prepareForm(page, webUrl, { con: false });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    },
    async run(page) {
      await page.waitForTimeout(800);
      await openPicker(page, '後攻');
      await page.waitForTimeout(800);
      const card = pickerCard(page, CON_MODEL);
      await card.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      await page.waitForTimeout(3000);
      await card.getByRole('button', { name: 'このAIにする' }).click();
      await page.waitForTimeout(1500);
      await scrollIntoCenter(page, '.model-slot.pro', 2500);
      await page.waitForTimeout(1500);
    },
  },
  {
    id: 'judge',
    kind: 'video',
    title: '作成の画面: 審判の欄までスクロールする(作らない)',
    loggedIn: true,
    async setup(page, { webUrl }) {
      await prepareForm(page, webUrl, { con: true });
      await jumpIntoCenter(page, '.model-slot.pro');
    },
    async run(page) {
      await page.waitForTimeout(800);
      await scrollIntoCenter(page, '.model-slot.judge', 2500);
      await page.waitForTimeout(2000);
    },
  },
  {
    id: 'turns',
    kind: 'video',
    title: '作成の画面: ターン数の欄までスクロールする(作らない)',
    loggedIn: true,
    async setup(page, { webUrl }) {
      await prepareForm(page, webUrl, { con: true });
      await jumpIntoCenter(page, '.model-slot.judge');
    },
    async run(page) {
      await page.waitForTimeout(800);
      await scrollIntoCenter(page, 'form select', 2000);
      await page.locator('form select').focus();
      await page.waitForTimeout(2500);
    },
  },
  {
    id: 'create',
    kind: 'video',
    title: '議論を本当に作る: 「議論を始める」を押す → カットインの「CLICK TO START」が出るまで(Bedrock の費用がかかる)',
    loggedIn: true,
    costs: true,
    async setup(page, { webUrl }) {
      await prepareForm(page, webUrl, { con: true });
      await jumpIntoCenter(page, 'form select');
    },
    async run(page, ctx) {
      await page.waitForTimeout(800);
      await scrollIntoCenter(page, 'form button[type="submit"]', 1500);
      await page.waitForTimeout(800);
      await page.locator('form button[type="submit"]').click();
      await page.waitForURL(/\/debates\//, { timeout: 30000 });
      ctx.saveDebateId(decodeURIComponent(page.url().split('/debates/')[1].split(/[?#]/)[0]));
      // カットインの「CLICK TO START」が出たら、押さずに少し映して終える(カットインの後は別に録る)
      await page.locator('.cutin-start').waitFor({ timeout: 30000 });
      await page.waitForTimeout(6000);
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
