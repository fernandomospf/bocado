// Home: hierarquia (um card de destaque + "N avisos"), uma chamada ao abrir, fim da página sem nada atrás da TabBar e
// topo sem faixa embaçada. Em 402x874, 390x844, 360x800 e 1280x800, claro e escuro.
// Uso: E2E_BASE_URL=http://localhost:3200 node --test e2e/home.e2e.mjs   (SHOTS_DIR=/pasta grava PNGs; E2E_QUICK=1 só 390 claro)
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
const minus = (n) => iso(new Date(Date.now() - n * 86_400_000));

let browser;
let state;
let api;

before(
  async () => {
    try {
      browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome' });
    } catch {
      browser = await chromium.launch();
    }
    api = await request.newContext();
    const email = 'e2e-home@example.test';
    await sleep(6500);
    let res = await api.post(`${BASE}/api/auth/register`, { data: { name: 'Pessoa Home', email, password: PASSWORD } });
    if (res.ok()) {
      assert.ok((await api.put(`${BASE}/api/profile`, { data: { sex: 'MALE', birthDate: '1988-03-02', heightCm: 180, weightKg: 90, activityLevel: 'MODERATE', goal: 'LOSE' } })).ok(), 'perfil');
      assert.ok((await api.patch(`${BASE}/api/profile/preferences`, { data: { glp1Mode: true } })).ok(), 'glp1');
      // Última refeição há 3 dias, comendo pouco nos 5 dias registrados: aparecem o "retorno" e o aviso de segurança
      for (const n of [3, 4, 5, 6, 7]) {
        assert.ok((await api.post(`${BASE}/api/meals`, { data: { date: minus(n), type: 'LUNCH', items: [{ name: 'Sopa', grams: 300, kcal: 300, protein: 12, carbs: 40, fat: 8 }] } })).ok(), 'refeição');
      }
    } else {
      res = await api.post(`${BASE}/api/auth/login`, { data: { email, password: PASSWORD } });
      assert.ok(res.ok(), 'login');
    }
    state = await api.storageState();
  },
  { timeout: 120_000 },
);
after(async () => {
  await browser?.close();
  await api?.dispose();
});

/** Rolagem horizontal e conteúdo atrás da TabBar (página rolada até o fim; ignora painéis fechados). */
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

/** Nada de vidro, gradiente, máscara ou desfoque sobre o topo (os 60px de cima) com scrollY = 0. */
function topBand() {
  const out = [];
  for (const y of [2, 12, 24, 40, 58]) {
    for (const el of document.elementsFromPoint(window.innerWidth / 2, y)) {
      if (el === document.documentElement || el === document.body) continue;
      const cs = getComputedStyle(el);
      const bf = cs.backdropFilter !== 'none' ? cs.backdropFilter : cs.webkitBackdropFilter !== 'none' ? cs.webkitBackdropFilter : '';
      if (bf || cs.maskImage !== 'none' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none') {
        out.push(`y${y} <${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 30)}">`);
      }
    }
  }
  return [...new Set(out)];
}

async function open(vp, scheme, path = '/') {
  const ctx = await browser.newContext({ viewport: vp, storageState: state, locale: 'pt-BR', colorScheme: scheme });
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) calls.push(u.pathname); });
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  return { ctx, page, calls };
}

for (const scheme of SCHEMES) {
  for (const vp of VIEWPORTS) {
    describe(`home ${vp.width}x${vp.height} ${scheme}`, () => {
      it('um card de destaque, o resto em "N avisos", uma chamada, sem faixa no topo e nada atrás da TabBar', { timeout: 90_000 }, async () => {
        const { ctx, page, calls } = await open(vp, scheme);
        try {
          await page.locator('.gauge-cluster .gauge-btn').first().waitFor();
          // Só UM card de destaque entre os de aviso (qual vence depende do dia: "Sua semana" > retorno > segurança)
          const featured = await page.locator('.today-screen').evaluate((el) => ['[aria-label="Sua semana"]', '[aria-label="Boas-vindas"]', '.note[role="note"]'].filter((q) => el.querySelector(q)).length);
          assert.equal(featured, 1, 'um único card em destaque');
          const avisos = page.getByRole('button', { name: /\d+ avisos?/ });
          assert.equal(await avisos.count(), 1, 'linha "N avisos"');
          await avisos.click();
          await page.locator('.sheet').getByRole('heading', { name: 'Avisos' }).waitFor();
          await page.locator('.sheet').getByText('Que bom te ver por aqui').waitFor();
          const sheet = await page.locator('.sheet').innerText();
          assert.ok(sheet.includes('Que bom te ver por aqui'), 'a folha traz o retorno');
          assert.ok(sheet.includes('ingestão tem ficado bem baixa'), 'a folha traz o aviso de segurança');
          assert.ok(sheet.includes('Primeiros passos'), 'conta nova: a folha traz os primeiros passos (menor prioridade)');
          await page.keyboard.press('Escape');

          // O carregamento inicial é uma chamada (além de /auth/me e /profile do app inteiro)
          const own = calls.filter((p) => !['/api/auth/me', '/api/profile'].includes(p));
          assert.ok(own.filter((p) => p === '/api/home').length === 1, `uma chamada /api/home (${own.join(', ')})`);
          assert.ok(own.length <= 2, `no máximo 2 chamadas além do app (${own.join(', ')})`);

          await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); });
          await page.waitForTimeout(400);
          assert.deepEqual(await page.evaluate(topBand), [], 'topo sem faixa');
          assert.deepEqual(await page.evaluate(audit), []);
          // Voltar ao topo depois de rolar: o topo continua limpo
          await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 600); });
          await page.waitForTimeout(300);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(400);
          assert.deepEqual(await page.evaluate(topBand), [], 'topo limpo ao voltar');
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-${vp.width}-${scheme}.png` });
        } finally {
          await ctx.close();
        }
      });
    });
  }
}
