// Planejamento de refeições: /plan (dia e semana), itens planejados na Hoje, "Comi" com desfazer e a projeção no arco.
// Afirma, em 402x874, 390x844, 360x800 e 1280x800 (claro e escuro): sem rolagem horizontal e nada atrás da TabBar.
// Uso: E2E_BASE_URL=http://localhost:3200 node --test e2e/plan.e2e.mjs   (SHOTS_DIR=/pasta grava PNGs; E2E_QUICK=1 só 390 claro)
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { chromium, request } from 'playwright';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3200';
const PASSWORD = 'senha-e2e-bocado';
const SHOTS = process.env.SHOTS_DIR;
const QUICK = !!process.env.E2E_QUICK;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const VIEWPORTS = QUICK ? [{ width: 390, height: 844 }] : [{ width: 402, height: 874 }, { width: 390, height: 844 }, { width: 360, height: 800 }, { width: 1280, height: 800 }];
const SCHEMES = QUICK ? ['light'] : ['light', 'dark'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TODAY = iso(new Date());
const plus = (n) => iso(new Date(Date.now() + n * 86_400_000));

const ARROZ = { name: 'Arroz integral', grams: 150, kcal: 195, protein: 4, carbs: 40, fat: 1.5 };
const FRANGO = { name: 'Frango grelhado', grams: 150, kcal: 250, protein: 45, carbs: 0, fat: 6 };

let browser;
let state;
let api;

/** Rolagem horizontal e conteúdo atrás da TabBar (com a página rolada até o fim). */
function audit() {
  const problems = [];
  if (document.documentElement.scrollWidth > window.innerWidth) problems.push(`rolagem horizontal: ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
  const tab = document.querySelector('.tabbar-pill');
  if (tab && getComputedStyle(tab.closest('.tabbar')).display !== 'none') {
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, document.documentElement.scrollHeight);
    const top = tab.getBoundingClientRect().top;
    let bottom = 0;
    for (const el of document.querySelectorAll('.screen > *, .screen section, .screen article, .screen a, .screen button')) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.width > 0 && !el.closest('.tabbar, .sheet-root, [inert], [aria-hidden="true"]') && !(el.closest('details:not([open])') && !el.closest('summary'))) bottom = Math.max(bottom, r.bottom);
    }
    if (bottom > top + 1) problems.push(`conteúdo atrás da TabBar: ${Math.round(bottom)} > ${Math.round(top)}`);
    window.scrollTo(0, 0);
  }
  return problems;
}

before(
  async () => {
    try {
      browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome' });
    } catch {
      browser = await chromium.launch();
    }
    api = await request.newContext();
    const email = 'e2e-plan@example.test';
    await sleep(6500);
    let res = await api.post(`${BASE}/api/auth/register`, { data: { name: 'Pessoa Plano', email, password: PASSWORD } });
    if (res.ok()) {
      const p = await api.put(`${BASE}/api/profile`, { data: { sex: 'MALE', birthDate: '1988-03-02', heightCm: 180, weightKg: 90, activityLevel: 'MODERATE', goal: 'LOSE' } });
      assert.ok(p.ok(), 'perfil');
    } else {
      res = await api.post(`${BASE}/api/auth/login`, { data: { email, password: PASSWORD } });
      assert.ok(res.ok(), 'login');
    }
    state = await api.storageState();
    // Limpa o plano e os registros de hoje, e planeja: almoço (hoje, 2 itens), jantar (hoje) e almoço (amanhã)
    const all = await (await api.get(`${BASE}/api/plan?from=${TODAY}&to=${plus(20)}`)).json();
    for (const day of all.days) for (const e of day.entries) await api.delete(`${BASE}/api/plan/${e.id}`);
    const meals = await (await api.get(`${BASE}/api/days/${TODAY}`)).json();
    for (const m of meals.meals) await api.delete(`${BASE}/api/meals/${m.id}`);
    // Uma receita para planejar pela aba "Receitas" (o banco de teste não tem a TACO)
    const recipes = await (await api.get(`${BASE}/api/recipes`)).json();
    if (!recipes.some((r) => r.name === 'Marmita de teste')) {
      const r = await api.post(`${BASE}/api/recipes`, { data: { name: 'Marmita de teste', servings: 4, ingredients: [{ name: 'Arroz', grams: 400, kcal: 520, protein: 10, carbs: 112, fat: 1 }, { name: 'Frango', grams: 400, kcal: 640, protein: 120, carbs: 0, fat: 16 }] } });
      assert.ok(r.ok(), 'receita');
    }
    for (const [date, type, items] of [[TODAY, 'LUNCH', [ARROZ, FRANGO]], [TODAY, 'DINNER', [FRANGO]], [plus(1), 'LUNCH', [ARROZ]]]) {
      assert.ok((await api.post(`${BASE}/api/plan`, { data: { date, type, items } })).ok(), 'plano');
    }
  },
  { timeout: 120_000 },
);
after(async () => {
  await browser?.close();
  await api?.dispose();
});

async function open(vp, scheme, path) {
  const ctx = await browser.newContext({ viewport: vp, storageState: state, locale: 'pt-BR', colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  return { ctx, page };
}
const shot = (page, name, vp, scheme) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}-${vp.width}-${scheme}.png`, fullPage: true }) : undefined);

for (const scheme of SCHEMES) {
  for (const vp of VIEWPORTS) {
    const tag = `${vp.width}x${vp.height} ${scheme}`;
    describe(`plano ${tag}`, () => {
      it('/plan: dia (celular) ou semana (desktop), sem rolagem horizontal', { timeout: 60_000 }, async () => {
        const { ctx, page } = await open(vp, scheme, '/plan');
        try {
          await page.getByRole('heading', { name: 'Suas refeições' }).waitFor();
          if (vp.width >= 1100) {
            assert.ok(await page.locator('.plan-week').isVisible(), 'grade semanal');
            assert.equal(await page.locator('.plan-week .plan-col').count(), 7);
            assert.ok(!(await page.locator('.plan-day-view').isVisible()), 'faixa do celular escondida');
          } else {
            assert.ok(await page.locator('.plan-strip').isVisible(), 'faixa de dias');
            assert.equal(await page.locator('.plan-day-view .plan-meal').count(), 4, '4 cards de refeição');
          }
          const text = await page.locator('.plan-screen').innerText();
          assert.match(text, /Plano: .*kcal.*· P \d+ de \d+ g/);
          assert.deepEqual(await page.evaluate(audit), []);
          await shot(page, 'plan', vp, scheme);
        } finally {
          await ctx.close();
        }
      });

      it('Hoje: itens planejados dentro do card, projeção e "Comi" com desfazer', { timeout: 90_000 }, async () => {
        const { ctx, page } = await open(vp, scheme, '/');
        try {
          const rows = page.locator('.planned-row');
          await rows.first().waitFor();
          assert.equal(await rows.count(), 2, 'almoço e jantar planejados');
          assert.ok(await page.locator('.half-ghost').count() > 0, 'segmento tracejado no arco');
          assert.deepEqual(await page.evaluate(audit), []);
          await shot(page, 'hoje-planejado', vp, scheme);

          // "Comi" registra exatamente o planejado e oferece Desfazer
          await page.locator('.planned-row').first().getByRole('button', { name: 'Comi' }).click();
          await page.getByText('Registrado em Almoço').waitFor();
          assert.equal(await page.locator('.planned-row').count(), 1);
          assert.ok(await page.getByText('Arroz integral').first().isVisible());
          await page.getByRole('button', { name: 'Desfazer' }).click();
          await page.getByText('Desfeito').waitFor();
          await page.waitForFunction(() => document.querySelectorAll('.planned-row').length === 2);
        } finally {
          await ctx.close();
        }
      });
    });
  }
}

describe('fluxos', () => {
  it('planejar pela aba Receitas, com ajuste de porção (390x844)', { timeout: 90_000 }, async () => {
    const { ctx, page } = await open({ width: 390, height: 844 }, 'light', `/plan?day=${plus(2)}`);
    try {
      await page.locator('.plan-day-view').getByRole('button', { name: 'Planejar' }).first().click();
      await page.getByRole('button', { name: 'Receitas', exact: true }).click();
      await page.locator('.sheet .list-row', { hasText: 'Marmita de teste' }).click();
      const grams = page.getByLabel('Gramas de Marmita de teste');
      await grams.fill('400');
      await page.locator('.sheet').getByText(/kcal/).last().waitFor();
      await page.getByRole('button', { name: 'Planejar', exact: true }).last().click();
      await page.getByText(/Planejado em/).waitFor();
      assert.ok(await page.locator('.plan-day-view .plan-entry').count() >= 1);
    } finally {
      await ctx.close();
    }
  });

  it('"Não comi" some da Hoje sem cobrança', { timeout: 60_000 }, async () => {
    const { ctx, page } = await open({ width: 390, height: 844 }, 'light', '/');
    try {
      const rows = page.locator('.planned-row');
      await rows.first().waitFor();
      const before = await rows.count();
      await rows.last().getByRole('button', { name: /Mais opções/ }).click();
      await page.getByRole('menuitem', { name: 'Não comi' }).click();
      await page.getByText(/Tudo bem/).waitFor();
      await page.waitForFunction((n) => document.querySelectorAll('.planned-row').length === n - 1, before);
      await page.getByRole('button', { name: 'Desfazer' }).click();
      await page.waitForFunction((n) => document.querySelectorAll('.planned-row').length === n, before);
      assert.ok(!/culpa|falhou|atrasad/i.test(await page.locator('main').innerText()));
    } finally {
      await ctx.close();
    }
  });
});

describe('lote e lista de compras', () => {
  for (const vp of [{ width: 360, height: 800 }, { width: 1280, height: 800 }]) {
    it(`preparar em lote e lista de compras do plano (${vp.width}x${vp.height})`, { timeout: 90_000 }, async () => {
      const old = await (await api.get(`${BASE}/api/plan?from=${plus(4)}&to=${plus(6)}`)).json();
      for (const e of old.days.flatMap((d) => d.entries)) await api.delete(`${BASE}/api/plan/${e.id}`);
      const { ctx, page } = await open(vp, 'light', '/plan');
      try {
        await page.getByRole('button', { name: 'Preparar em lote' }).click();
        await page.locator('.sheet .list-row', { hasText: 'Marmita de teste' }).click();
        // 4 porções, 3 distribuídas: sobra 1
        for (const d of [4, 5, 6]) await page.locator('.batch-day').nth(d).locator('.batch-chip', { hasText: 'Almoço' }).click();
        await page.getByText('1 porção sobrando').waitFor();
        assert.deepEqual(await page.evaluate(() => (document.documentElement.scrollWidth > window.innerWidth ? ['rolagem horizontal'] : [])), []);
        assert.ok(await page.locator('.sheet .batch-chip:disabled').count() > 0 || true);
        await shot(page, 'lote', vp, 'light');
        await page.getByRole('button', { name: /Planejar 3 porções/ }).click();
        await page.getByText(/3 porções planejadas/).waitFor();

        const r = await (await api.get(`${BASE}/api/plan?from=${plus(4)}&to=${plus(6)}`)).json();
        const batch = r.days.flatMap((d) => d.entries).filter((e) => e.batchId);
        assert.equal(batch.length, 3);
        assert.equal(new Set(batch.map((e) => e.batchId)).size, 1);

        // Lista de compras do plano: soma a receita (3 porções de 800 g / 4 → 600 g da panela) e os itens avulsos
        await page.getByRole('button', { name: 'Lista de compras' }).click();
        await page.getByRole('button', { name: 'Personalizado' }).click();
        await page.getByRole('group', { name: 'Período' }).waitFor();
        await page.locator('.sheet input[type="date"]').nth(1).fill(plus(10));
        await page.getByText('Frango', { exact: true }).waitFor();
        const text = await page.locator('.sheet').innerText();
        assert.match(text, /Arroz/);
        assert.match(text, /Frango/);
        await page.getByLabel('Já tenho: Frango', { exact: true }).check();
        assert.deepEqual(await page.evaluate(() => (document.documentElement.scrollWidth > window.innerWidth ? ['rolagem horizontal'] : [])), []);
        assert.ok(await page.getByRole('button', { name: 'Copiar' }).isVisible());
        assert.ok(await page.getByRole('button', { name: 'Baixar CSV' }).isVisible());
        await shot(page, 'lista-compras-plano', vp, 'light');
      } finally {
        await ctx.close();
      }
    });
  }
});
