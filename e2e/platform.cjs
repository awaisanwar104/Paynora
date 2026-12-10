// End-to-end test of Part 4 (payroll, projects, time, API, webhooks, phones). Start the app with
// WEBHOOKS_ALLOW_PRIVATE=1 (so webhooks can reach this script's local receiver), then:
//   BASE_URL=http://localhost:3000 node e2e/platform.cjs
const { chromium, devices } = require('playwright');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const OUT = process.env.SHOTS_DIR || path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const B = process.env.BASE_URL || 'http://localhost:3000';
const HOOK_PORT = Number(process.env.HOOK_PORT || 3999);

const received = [];
const receiver = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => { received.push({ headers: req.headers, body }); res.writeHead(200); res.end('ok'); });
}).listen(HOOK_PORT);

(async () => {
  const browser = await chromium.launch(); globalThis.__b = browser;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const shot = (n, p = page) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  const step = (s) => console.log('✓', s);
  const pick = async (sel, label) => {
    const v = await page.$eval(sel, (s, l) => { const o = [...s.options].find((o) => o.textContent.includes(l)); if (!o) throw new Error('no option ' + l); return o.value; }, label);
    await page.selectOption(sel, v);
  };
  const expectText = async (text) => { await page.waitForSelector(`text=${text}`, { timeout: 10000 }); };
  const waitFor = async (cond, what, ms = 10000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) throw new Error('timed out waiting for ' + what); await new Promise((r) => setTimeout(r, 100)); } };

  await page.goto(B + '/signup');
  await page.fill('#name', 'Platform Tester'); await page.fill('#email', `plat${Date.now()}@paynora.test`); await page.fill('#password', 'Paynora2026secure');
  await page.click('button:has-text("Create account")'); await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Northwind Studio'); await page.click('button:has-text("Create company")'); await page.waitForURL('**/dashboard**');
  step('signed up');

  // ---------------------------------------------------------------- payroll
  await page.goto(B + '/payroll'); await shot('60-payroll-setup');
  await page.selectOption('#frequency', 'MONTHLY');
  await page.click('button:has-text("Set up payroll")'); await page.waitForURL('**/payroll/employees/new?setup=1');
  step('payroll set up (monthly, Payroll taxes account picked from the chart)');

  await page.fill('#firstName', 'Sara'); await page.fill('#lastName', 'Lee'); await page.fill('#jobTitle', 'Designer'); await page.fill('#payRate', '60,000');
  await page.click('button:has-text("Add employee")'); await page.waitForURL('**?created=1');
  await page.goto(B + '/payroll/employees/new');
  await page.fill('#firstName', 'Omar'); await page.fill('#lastName', 'Khan'); await page.check('input[value=HOURLY]');
  await page.fill('#payRate', '20'); await page.fill('#defaultHours', '80');
  await page.click('button:has-text("Add employee")'); await page.waitForURL('**?created=1');
  step('employees added: Sara (salary 60,000) and Omar (20.00/h)');

  await page.goto(B + '/payroll/items');
  await page.fill('#name', 'Income tax'); await page.selectOption('#kind', 'EMPLOYEE_TAX'); await page.fill('#rate', '10');
  await page.click('button:has-text("Add")'); await expectText('Added. It applies');
  await page.fill('#name', 'Employer social tax'); await page.selectOption('#kind', 'EMPLOYER_TAX'); await page.fill('#rate', '7.65');
  await page.click('button:has-text("Add")'); await page.waitForSelector('td:has-text("Employer social tax")');
  await shot('61-payroll-items'); step('taxes added: income tax 10%, employer 7.65%');

  await page.goto(B + '/payroll/run');
  await page.fill('[aria-label="Hours for Omar Khan"]', '75');
  await page.click('button:has-text("Preview")'); await expectText('total cost to the company');
  const foot = await page.textContent('tfoot');
  if (!foot.includes('$6,500.00') || !foot.includes('$650.00') || !foot.includes('$5,850.00')) throw new Error('preview totals wrong: ' + foot);
  await shot('62-payroll-preview'); step('preview: gross 6,500.00, tax 650.00, net 5,850.00');
  await page.click('button:has-text("Run payroll")'); await page.waitForURL('**/payroll/runs/**?created=1');
  await shot('63-pay-run'); step('payroll run and posted');

  const stubHref = await page.getAttribute('tbody tr:has-text("Omar Khan") a:has-text("Pay stub")', 'href');
  await page.goto(B + stubHref); await expectText('Net pay');
  const stub = await page.textContent('article');
  if (!stub.includes('75 h') || !stub.includes('$1,350.00')) throw new Error('pay stub wrong: ' + stub.slice(0, 400));
  await shot('64-pay-stub'); step('pay stub: 75 h × 20.00, net 1,350.00, with year to date');

  await page.goto(B + '/payroll/liabilities');
  if ((await page.inputValue('#amount')) !== '1,147.25') throw new Error('owed amount wrong: ' + (await page.inputValue('#amount')));
  await page.fill('#payee', 'Tax office');
  await page.click('button:has-text("Record payment")'); await page.waitForURL('**?paid=1');
  await expectText('$0.00'); step('paid 1,147.25 to the tax office; nothing owed');

  // ---------------------------------------------------------------- projects and time
  await page.goto(B + '/sales/customers/new'); await page.fill('#displayName', 'Acme Ltd'); await page.click('button:has-text("Create customer")'); await page.waitForURL(/customers\/c/);
  await page.goto(B + '/projects/new');
  await page.fill('#name', 'Website'); await pick('#customerId', 'Acme Ltd'); await page.fill('#hourlyRate', '100'); await page.fill('#budget', '1000');
  await page.click('button:has-text("Create project")'); await page.waitForURL('**/projects/**?created=1');
  const projectUrl = page.url().split('?')[0];
  step('project created for Acme at 100.00/h');

  await page.click('a:has-text("Log time")'); await page.waitForURL('**/time?project=**');
  await page.fill('#date', '2026-11-03'); await page.fill('#duration', '2:00'); await page.fill('#description', 'Wireframes');
  if ((await page.inputValue('[aria-label="Rate per hour"]')) !== '100.00') throw new Error('project rate not filled in');
  await page.click('button:has-text("Log time")'); await expectText('Time logged.');
  await page.fill('#date', '2026-11-04'); await page.fill('#duration', '1.5'); await page.fill('#description', 'Internal review');
  await page.uncheck('input[name=billable]'); await page.selectOption('#who', { label: 'Omar Khan' });
  await page.click('button:has-text("Log time")'); await page.waitForTimeout(800);
  await page.goto(B + '/time?week=2026-11-03'); await page.waitForSelector('text=Internal review');
  if (!(await page.textContent('main')).includes('3:30 logged · 2:00 billable')) throw new Error('week totals wrong');
  await shot('65-time-week');
  step('time logged: 2:00 billable, 1:30 by Omar not billable');

  await page.goto(B + '/time/bill'); await expectText('To invoice');
  if (!(await page.textContent('tfoot')).includes('$200.00')) throw new Error('bill total wrong');
  await shot('66-bill-time');
  await page.click('button:has-text("Create invoice")'); await page.waitForURL('**/sales/invoices/**?created=1');
  if (!(await page.textContent('main')).includes('200.00')) throw new Error('invoice from time wrong');
  step('billable time turned into an invoice for 200.00');

  await page.goto(B + '/expenses/spend/new?project=' + projectUrl.split('/').pop());
  if (!(await page.$eval('#project', (s) => s.options[s.selectedIndex].textContent)).includes('Website')) throw new Error('project not preselected');
  await pick('[aria-label="Line 1 category"]', 'Software'); await page.fill('[aria-label="Line 1 amount"]', '50');
  await page.click('button:has-text("Save expense")'); await page.waitForURL('**?created=1');
  await page.goto(projectUrl);
  const cards = await page.textContent('main');
  if (!cards.includes('$200.00') || !cards.includes('$50.00') || !cards.includes('$120.00') || !cards.includes('$30.00')) throw new Error('project figures wrong: ' + cards.slice(0, 600));
  await shot('67-project'); step('project: income 200, costs 50, Omar\'s labour 30 (1.5 h × 20), profit 120');

  await page.goto(B + '/reports/project-profitability'); await expectText('Project profitability'); await shot('68-report-projects');
  await page.goto(B + '/reports/payroll-summary?preset=this-year&from=2026-01-01&to=2026-12-31'); await expectText('Sara Lee');
  step('project profitability and payroll summary reports');

  // ---------------------------------------------------------------- API
  await page.goto(B + '/settings/api');
  await page.fill('#keyName', 'E2E script'); await page.selectOption('#scope', 'WRITE');
  await page.click('button:has-text("Create key")'); await page.waitForSelector('[aria-label="New API key"]');
  const key = await page.inputValue('[aria-label="New API key"]');
  await shot('69-api-keys');
  const api = (p, init = {}) => fetch(`${B}/api/v1/${p}`, { ...init, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init.headers || {}) } });
  const list = await (await api('customers')).json();
  if (list.data.length !== 1 || list.data[0].display_name !== 'Acme Ltd') throw new Error('API list wrong: ' + JSON.stringify(list));
  const created = await api('customers', { method: 'POST', body: JSON.stringify({ display_name: 'API Customer', email: 'api@example.test' }) });
  if (created.status !== 201) throw new Error('API create failed: ' + created.status);
  if ((await fetch(`${B}/api/v1/customers`)).status !== 401) throw new Error('API without key not refused');
  const tb = await (await api('reports/trial-balance')).json();
  if (!tb.check.ok) throw new Error('API trial balance not balanced');
  step('API: key shown once, list, create (201), 401 without key, reports as JSON');

  // ---------------------------------------------------------------- webhooks
  await page.goto(B + '/settings/webhooks');
  await page.fill('#url', `http://127.0.0.1:${HOOK_PORT}/hook`);
  await page.check('input[value="customer.create"]');
  await page.click('button:has-text("Add webhook")'); await page.waitForURL('**/settings/webhooks/**?created=1');
  await page.click('button:has-text("Send test event")'); await expectText('Test event delivered (200)');
  await page.click('button:has-text("Show signing secret")');
  const secret = await page.inputValue('[aria-label="Signing secret"]');
  const before = received.length;
  await page.goto(B + '/sales/customers/new'); await page.fill('#displayName', 'Hooked Co'); await page.click('button:has-text("Create customer")'); await page.waitForURL(/customers\/c/);
  await waitFor(() => received.length > before, 'customer.create webhook');
  const hook = received[received.length - 1];
  const [t, v1] = hook.headers['paynora-signature'].split(',').map((x) => x.split('=')[1]);
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${hook.body}`).digest('hex');
  if (v1 !== expected) throw new Error('webhook signature does not verify');
  if (JSON.parse(hook.body).data.summary !== 'Added customer Hooked Co') throw new Error('webhook body wrong: ' + hook.body);
  await page.goto(B + '/settings/webhooks'); await page.click('a:has-text("127.0.0.1")'); await page.waitForSelector('td:has-text("customer.create")');
  await shot('70-webhook'); step('webhook: test event, then customer.create delivered with a valid signature');

  // ---------------------------------------------------------------- phones
  const phone = await browser.newContext({ ...devices['iPhone 13'], storageState: await context.storageState() });
  const m = await phone.newPage();
  m.on('pageerror', (e) => errors.push(String(e)));
  const fits = () => m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  await m.goto(B + '/dashboard');
  if (!(await fits())) throw new Error('dashboard wider than the phone screen');
  if (await m.isVisible('nav[aria-label=Main]')) throw new Error('sidebar showing on a phone');
  await shot('71-phone-dashboard', m);
  await m.click('button[aria-label="Open menu"]'); await m.waitForSelector('[role=dialog] nav[aria-label=Main]');
  await shot('72-phone-menu', m);
  await m.click('[role=dialog] a:has-text("Time")'); await m.waitForURL('**/time');
  if (await m.isVisible('[role=dialog]')) throw new Error('menu stayed open');
  if (!(await fits())) throw new Error('time page wider than the phone screen');
  await shot('73-phone-time', m);
  const manifest = await (await fetch(B + '/manifest.webmanifest')).json();
  const icon = await fetch(B + manifest.icons[0].src);
  if (manifest.display !== 'standalone' || icon.headers.get('content-type') !== 'image/png') throw new Error('manifest or icon wrong');
  await phone.close();
  step('phone: menu drawer, pages fit the screen, installable manifest with icons');

  await page.goto(B + '/reports/trial-balance'); await expectText('Balanced: debits equal credits'); step('trial balance balanced');
  const real = errors.filter((e) => !/Failed to load resource.*(401|403|404)/.test(e));
  console.log('console errors:', real.length ? real : 'none');
  await browser.close(); receiver.close();
  if (real.length) process.exit(1);
})().catch(async (e) => { console.error('✗', e.message); await globalThis.__b?.close(); receiver.close(); process.exit(1); });
