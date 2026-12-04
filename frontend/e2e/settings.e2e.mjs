// Ajustes (aba Perfil): lista de seções com resumo, busca, subtelas com "Voltar", redirecionamentos e o card "Primeiros passos".
// Em 402x874, 390x844, 360x800 e 1280x800, claro e escuro: sem rolagem horizontal e nada atrás da TabBar.
// Uso: E2E_BASE_URL=http://localhost:3200 node --test e2e/settings.e2e.mjs   (SHOTS_DIR=/pasta grava PNGs; E2E_QUICK=1 só 390 claro)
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
const SLUGS = ['metas', 'peso', 'agua', 'movimento', 'suplementos', 'casa', 'relatorios', 'dados', 'atalhos', 'acessibilidade', 'ia', 'privacidade'];

let browser;
let main;
let fresh;
let api;
let apiFresh;

async function account(ctx, email, name) {
  await sleep(6500);
  let res = await ctx.post(`${BASE}/api/auth/register`, { data: { name, email, password: PASSWORD } });
  if (res.ok()) {
    assert.ok((await ctx.put(`${BASE}/api/profile`, { data: { sex: 'MALE', birthDate: '1988-03-02', heightCm: 180, weightKg: 90, activityLevel: 'MODERATE', goal: 'LOSE' } })).ok(), 'perfil');
  } else {
    res = await ctx.post(`${BASE}/api/auth/login`, { data: { email, password: PASSWORD } });
    assert.ok(res.ok(), 'login');
  }
  return ctx.storageState();
}

before(
  async () => {
    try {
      browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome' });
    } catch {
      browser = await chromium.launch();
    }
    api = await request.newContext();
    main = await account(api, 'e2e-settings@example.test', 'Pessoa Ajustes');
    apiFresh = await request.newContext();
    fresh = await account(apiFresh, `e2e-first-${Date.now()}@example.test`, 'Pessoa Nova');
  },
  { timeout: 120_000 },
);
after(async () => {
  await browser?.close();
  await api?.dispose();
  await apiFresh?.dispose();
});

function audit() {
  const problems = [];
  if (document.documentElement.scrollWidth > window.innerWidth) problems.push(`rolagem horizontal: ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
  const tab = document.querySelector('.tabbar-pill');
  if (tab && getComputedStyle(tab.closest('.tabbar')).display !== 'none') {
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, document.documentElement.scrollHeight);
    const top = tab.getBoundingClientRect().top;
    let bottom = 0;
    for (const el of document.querySelectorAll('.screen *')) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.width > 0 && !el.closest('.tabbar, .sheet-root, [inert], [aria-hidden="true"]') && !(el.closest('details:not([open])') && !el.closest('summary'))) bottom = Math.max(bottom, r.bottom);
    }
    if (bottom > top - 8) problems.push(`conteúdo perto/atrás da TabBar: ${Math.round(bottom)} > ${Math.round(top)}`);
    window.scrollTo(0, 0);
  }
  return problems;
}

async function open(state, vp, scheme, path) {
  const ctx = await browser.newContext({ viewport: vp, storageState: state, locale: 'pt-BR', colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  return { ctx, page };
}

for (const scheme of SCHEMES) {
  for (const vp of VIEWPORTS) {
    describe(`ajustes ${vp.width}x${vp.height} ${scheme}`, () => {
      it('lista: cartão do usuário, Metas, Peso e as 13 seções com resumo de uma linha', { timeout: 60_000 }, async () => {
        const { ctx, page } = await open(main, vp, scheme, '/profile');
        try {
          await page.getByRole('heading', { name: 'Perfil' }).waitFor();
          await page.getByRole('region', { name: 'Metas' }).waitFor();
          await page.getByRole('region', { name: 'Peso' }).waitFor();
          const rows = page.locator('.settings-row');
          assert.equal(await rows.count(), 13);
          // Resumo preenchido (nada de "…") e em uma linha só
          await page.waitForFunction(() => ![...document.querySelectorAll('.settings-row .list-row-sub')].some((e) => e.textContent.trim() === '…'));
          for (const sub of await page.locator('.settings-row .list-row-sub').all()) {
            const lines = await sub.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
            assert.ok(lines <= 2, `resumo longo demais: ${await sub.innerText()}`);
          }
          const text = await page.locator('.settings-list').innerText();
          assert.match(text, /Água\n.*(meta automática|desligado)/);
          assert.match(text, /Suplementos e medicações\n.*desligados/);
          assert.deepEqual(await page.evaluate(audit), []);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/ajustes-${vp.width}-${scheme}.png`, fullPage: true });
        } finally {
          await ctx.close();
        }
      });

      it('busca por seção e por opção, e uma subtela com "Voltar"', { timeout: 60_000 }, async () => {
        const { ctx, page } = await open(main, vp, scheme, '/profile');
        try {
          const search = page.getByRole('searchbox', { name: 'Buscar ajuste' });
          await search.fill('agua');
          assert.equal(await page.locator('.settings-row').count(), 1);
          await search.fill('esconder calorias');
          assert.match(await page.locator('.settings-list').innerText(), /Metas e plano/);
          await search.fill('zzz');
          await page.getByText('Nenhum ajuste com esse nome.').waitFor();
          await search.fill('acessibilidade');
          await page.locator('.settings-row').first().click();
          await page.waitForURL('**/profile/acessibilidade');
          await page.getByRole('heading', { name: 'Acessibilidade', level: 1 }).waitFor();
          await page.getByText('Alto contraste').first().waitFor();
          assert.deepEqual(await page.evaluate(audit), []);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/ajustes-sub-${vp.width}-${scheme}.png`, fullPage: true });
          await page.getByRole('link', { name: 'Voltar para Ajustes' }).click();
          await page.waitForURL('**/profile');
        } finally {
          await ctx.close();
        }
      });
    });
  }
}

describe('subtelas e redirecionamentos', () => {
  it('cada seção abre e não tem rolagem horizontal (390x844)', { timeout: 180_000 }, async () => {
    for (const slug of SLUGS) {
      const { ctx, page } = await open(main, { width: 390, height: 844 }, 'light', `/profile/${slug}`);
      try {
        await page.getByRole('link', { name: 'Voltar para Ajustes' }).waitFor();
        await page.waitForTimeout(300);
        assert.deepEqual(await page.evaluate(audit), [], slug);
      } finally {
        await ctx.close();
      }
    }
  });

  it('links antigos: /perfil, /perfil/agua e #exportar continuam funcionando', { timeout: 60_000 }, async () => {
    let { ctx, page } = await open(main, { width: 390, height: 844 }, 'light', '/perfil');
    assert.match(page.url(), /\/profile$/);
    await ctx.close();
    ({ ctx, page } = await open(main, { width: 390, height: 844 }, 'light', '/perfil/agua'));
    assert.match(page.url(), /\/profile\/agua$/);
    await ctx.close();
    ({ ctx, page } = await open(main, { width: 390, height: 844 }, 'light', '/profile#exportar'));
    await page.waitForURL('**/profile/dados#exportar');
    await ctx.close();
    ({ ctx, page } = await open(main, { width: 390, height: 844 }, 'light', '/profile/inexistente'));
    assert.ok((await page.title()).length > 0);
    assert.ok(await page.getByText(/não encontrad|404/i).first().isVisible());
    await ctx.close();
  });
});

describe('Primeiros passos', () => {
  it('conta nova: card com 6 itens, marcados sozinhos, sem pressão; "Ocultar" some e continua oculto', { timeout: 90_000 }, async () => {
    const { ctx, page } = await open(fresh, { width: 390, height: 844 }, 'light', '/');
    try {
      const card = page.getByRole('region', { name: 'Primeiros passos' });
      await card.waitFor();
      assert.equal(await card.locator('li').count(), 6);
      const text = await card.innerText();
      assert.ok(!/%|ainda não|falta|atrasad|culpa/i.test(text), text);
      assert.equal(await card.locator('[data-done]').count(), 0);
      assert.deepEqual(await page.evaluate(audit), []);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/primeiros-passos-390.png`, fullPage: true });
    } finally {
      await ctx.close();
    }

    // Usar um recurso marca o item sozinho (água, por exemplo)
    assert.ok((await apiFresh.post(`${BASE}/api/water`, { data: { date: new Date().toISOString().slice(0, 10), amountMl: 200 } })).ok(), 'água');
    {
      const { ctx: c2, page: p2 } = await open(fresh, { width: 390, height: 844 }, 'light', '/');
      try {
        const card = p2.getByRole('region', { name: 'Primeiros passos' });
        await card.waitFor();
        assert.equal(await card.locator('[data-done]').count(), 1);
        await card.getByRole('button', { name: 'Ocultar' }).click();
        await card.waitFor({ state: 'detached' });
        await p2.reload();
        await p2.waitForLoadState('networkidle');
        assert.equal(await p2.getByRole('region', { name: 'Primeiros passos' }).count(), 0, 'continua oculto');
      } finally {
        await c2.close();
      }
    }
  });
});
