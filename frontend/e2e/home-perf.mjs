// Mede a Home: requisições à API ao abrir e tempo até o resumo do dia aparecer. Uso: node e2e/home-perf.mjs [conta]
import { chromium, request } from 'playwright';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3200';
const RUNS = 5;
const api = await request.newContext();
const login = await api.post(`${BASE}/api/auth/login`, { data: { email: process.env.E2E_EMAIL ?? 'e2e-plan@example.test', password: 'senha-e2e-bocado' } });
if (!login.ok()) throw new Error('login');
const state = await api.storageState();
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const rows = [];
for (let i = 0; i < RUNS; i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state, locale: 'pt-BR' });
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) calls.push(new URL(r.url()).pathname + new URL(r.url()).search.replace(/(date|from|to|today|week)=[^&]*/g, '$1=…')); });
  const t0 = Date.now();
  await page.goto(`${BASE}/`);
  await page.waitForSelector('.gauge-cluster:not([aria-busy]) .gauge-btn', { timeout: 20000 });
  const tReady = Date.now() - t0;
  await page.waitForLoadState('networkidle');
  rows.push({ ready: tReady, idle: Date.now() - t0, n: calls.length, calls });
  await ctx.close();
}
await browser.close();
const med = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(RUNS / 2)];
console.log(JSON.stringify({ requests: med('n'), medianReadyMs: med('ready'), medianIdleMs: med('idle') }));
if (process.env.LIST) console.log([...new Set(rows[RUNS - 1].calls)].sort().join('\n'));
await api.dispose();
