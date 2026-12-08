// End-to-end test of Part 3 (banking, receipts, reconciliation, reports). Start the app, then:
//   BASE_URL=http://localhost:3000 node e2e/banking.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const os = require('os');
const OUT = process.env.SHOTS_DIR || path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const B = process.env.BASE_URL || 'http://localhost:3000';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paynora-e2e-'));
const file = (name, content) => { const p = path.join(tmp, name); fs.writeFileSync(p, content); return p; };

(async () => {
  const browser = await chromium.launch(); globalThis.__b = browser;
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  const step = (s) => console.log('✓', s);
  const pick = async (sel, label) => {
    const v = await page.$eval(sel, (s, l) => { const o = [...s.options].find((o) => o.textContent.includes(l)); if (!o) throw new Error('no option ' + l); return o.value; }, label);
    await page.selectOption(sel, v);
  };
  const row = (text) => page.locator('tbody tr', { hasText: text });

  await page.goto(B + '/signup');
  await page.fill('#name', 'Bank Tester'); await page.fill('#email', `bank${Date.now()}@paynora.test`); await page.fill('#password', 'Paynora2026secure');
  await page.click('button:has-text("Create account")'); await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Harbor Design'); await page.click('button:has-text("Create company")'); await page.waitForURL('**/dashboard**');
  step('signed up');

  // a customer payment already recorded, to be matched later
  await page.goto(B + '/sales/customers/new'); await page.fill('#displayName', 'Acme Ltd'); await page.click('button:has-text("Create customer")'); await page.waitForURL(/customers\/c/);
  await page.goto(B + '/sales/invoices/new'); await pick('#customer', 'Acme Ltd'); await page.fill('#date', '2026-11-01');
  await pick('[aria-label="Line 1 product"]', 'Services'); await page.fill('[aria-label="Line 1 description"]', 'Design work'); await page.fill('[aria-label="Line 1 rate"]', '500');
  await page.click('button:has-text("Save invoice")'); await page.waitForURL('**?created=1');
  await page.click('a:has-text("Receive payment")'); await page.waitForURL(/payments\/new/); await page.fill('#date', '2026-11-04');
  await pick('#account', 'Business checking');
  await page.click('button:has-text("Save payment")'); await page.waitForURL('**?created=1'); step('invoice paid into checking (500.00)');

  // import a CSV statement (month-first dates)
  const csv = file('nov.csv', 'Date,Description,Amount,Balance\n11/02/2026,GITHUB INC SAN FRANCISCO,-21.00,979.00\n11/03/2026,POS STARBUCKS #12,-4.50,974.50\n11/05/2026,DEPOSIT ACME LTD,500.00,1474.50\n11/14/2026,Monthly service charge,-15.00,1459.50\n11/15/2026,Transfer to savings,-100.00,1359.50\n');
  await page.goto(B + '/banking'); await shot('40-banking-empty');
  await page.click('a:has-text("Import statement")'); await page.waitForURL('**/banking/import**');
  await pick('#account', 'Business checking');
  await page.setInputFiles('#file', csv);
  await page.waitForSelector('text=5 lines'); await shot('41-import-preview');
  if ((await page.inputValue('#mapDateFmt')) !== 'mdy') throw new Error('date order not detected');
  step('CSV read in the browser, month/day/year detected');
  await page.click('button:has-text("Import 5 lines")'); await page.waitForURL('**/banking?imported=1**');
  await shot('42-review'); step('imported: ' + (await page.textContent('[role=status]')).trim());

  // review
  const ghCat = await page.$eval('[aria-label="Category for GITHUB INC SAN FRANCISCO"]', (s) => s.options[s.selectedIndex].textContent);
  if (!/Software/.test(ghCat)) throw new Error('GitHub not suggested as software: ' + ghCat); step('GitHub suggested as ' + ghCat);
  await row('GITHUB INC').getByRole('button', { name: 'Add' }).click();
  await page.waitForFunction(() => !document.body.innerText.includes('GITHUB INC SAN FRANCISCO'));
  step('GitHub added to the books');
  await pick('[aria-label="Category for POS STARBUCKS #12"]', 'Travel');
  await row('STARBUCKS').getByRole('button', { name: 'Add' }).click();
  await page.waitForFunction(() => !document.body.innerText.includes('POS STARBUCKS'));
  await row('DEPOSIT ACME').getByRole('button', { name: /Match:/ }).click();
  await page.waitForFunction(() => !document.body.innerText.includes('DEPOSIT ACME LTD'));
  step('deposit matched to the recorded payment (not counted twice)');
  await row('Monthly service charge').getByRole('button', { name: 'Add' }).click();
  await page.waitForFunction(() => !document.body.innerText.includes('Monthly service charge'));
  await row('Transfer to savings').getByRole('button', { name: 'Exclude' }).click();
  await page.waitForSelector('text=All caught up'); step('all lines dealt with');

  // undo one
  await page.click('a:has-text("In your books")'); await page.waitForURL(/tab=posted/); await shot('43-in-books');
  await row('POS STARBUCKS').getByRole('button', { name: 'Undo' }).click();
  await page.waitForFunction(() => !document.body.innerText.includes('POS STARBUCKS'));
  step('undo sent the coffee back to review');

  // rule that adds automatically
  await page.goto(B + '/banking/rules/new');
  await page.fill('#contains', 'coffee shop'); await pick('#categoryAccountId', 'Office supplies'); await page.check('input[name=autoAdd]');
  await page.click('button:has-text("Create rule")'); await page.waitForURL('**/banking/rules?saved=1'); await shot('44-rules');
  await page.goto(B + '/banking/import'); await pick('#account', 'Business checking');
  await page.setInputFiles('#file', file('nov2.csv', 'Date,Description,Amount\n2026-11-20,COFFEE SHOP DOWNTOWN,-3.00\n2026-11-02,GITHUB INC SAN FRANCISCO,-21.00\n'));
  await page.waitForSelector('text=2 lines'); await page.click('button:has-text("Import 2 lines")'); await page.waitForURL('**/banking?imported=1**');
  const msg = await page.textContent('[role=status]');
  if (!/1 new line, skipped 1 already imported, 1 added automatically/.test(msg)) throw new Error('unexpected: ' + msg);
  step('second import: ' + msg.trim());

  // reconcile: 500 − 21 − 15 − 3 = 461.00 (coffee 4.50 still in review)
  await page.goto(B + '/banking/reconcile'); await pick('#account', 'Business checking'); await page.fill('#date', '2026-11-30'); await page.fill('#balance', '461.00');
  await page.click('button:has-text("Start reconciling")'); await page.waitForURL(/reconcile\/c/);
  await page.waitForSelector('text=Everything agrees'); await shot('45-reconcile'); step('statement lines pre-ticked; difference is zero');
  await page.click('button:has-text("Finish reconciliation")'); await page.waitForURL('**/reconcile?finished=1'); step('reconciliation finished');

  // receipt → expense
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.goto(B + '/banking/receipts');
  await page.setInputFiles('#file', file('receipt.png', png)); await page.fill('#vendorName', 'Office Depot'); await page.fill('#rdate', '2026-11-21'); await page.fill('#ramount', '12.50');
  await page.click('button:has-text("Upload receipt")'); await page.waitForSelector('text=Receipt saved.'); await page.waitForSelector('text=Office Depot'); await shot('46-receipts');
  await pick('select[aria-label="Category"]', 'Office supplies'); await pick('select[aria-label="Paid from"]', 'Credit card');
  await page.click('button:has-text("Create expense")'); await page.waitForURL('**/expenses/spend/*?created=1');
  if (!(await page.isVisible('a:has-text("receipt.png")'))) throw new Error('receipt not linked'); step('receipt became an expense with the file attached');
  const img = await page.request.get(page.url().replace(/\/expenses.*/, '') + (await page.getAttribute('a:has-text("receipt.png")', 'href')));
  if (img.headers()['content-type'] !== 'image/png') throw new Error('receipt not served'); step('receipt file served to company members');

  // reports
  await page.goto(B + '/reports'); await shot('47-reports'); step('reports index');
  await page.goto(B + '/reports/cash-flow?from=2026-01-01&to=2026-12-31'); await shot('48-cash-flow');
  if (!(await page.isVisible('text=Agrees with the change in your bank and cash accounts'))) throw new Error('cash flow does not agree'); step('cash flow agrees with cash');
  await page.goto(B + '/reports/profit-and-loss?from=2026-09-01&to=2026-12-31&columns=month'); await shot('49-pnl-month');
  if (!(await page.isVisible('th:has-text("Nov 2026")'))) throw new Error('no month columns'); step('P&L by month');
  await page.goto(B + '/reports/general-ledger?from=2026-11-01&to=2026-11-30'); await shot('50-gl'); step('general ledger');
  await page.goto(B + '/reports/expenses-by-vendor?from=2026-11-01&to=2026-11-30'); await shot('51-exp-vendor'); step('expenses by vendor');
  const res = await page.request.get(B + '/reports/profit-and-loss/csv?from=2026-11-01&to=2026-11-30');
  const body = await res.text();
  if (!/text\/csv/.test(res.headers()['content-type']) || !body.includes('Net income,')) throw new Error('bad CSV'); step('CSV export: ' + body.split('\r\n').length + ' lines');
  await page.goto(B + '/reports/profit-and-loss?preset=this-year&columns=quarter');
  await page.click('button:has-text("Save as custom report")'); await page.fill('[aria-label="Report name"]', 'Quarterly P&L');
  await page.click('form button:has-text("Save")'); await page.waitForSelector('text=Saved as "Quarterly P&L"');
  await page.goto(B + '/reports'); await page.click('a:has-text("Quarterly P&L")'); await page.waitForSelector('th:has-text("Q4")'); step('custom report saved and reopened');
  await page.goto(B + '/reports/trial-balance'); if (!(await page.isVisible('text=Balanced'))) throw new Error('TB'); step('trial balance balanced');
  await page.goto(B + '/dashboard'); await shot('52-dashboard');

  console.log('console errors:', errors.length ? errors : 'none');
  await browser.close();
  if (errors.length) process.exit(1);
})().catch(async (e) => {
  console.error('FAILED:', e.message);
  try { const p = (await globalThis.__b.contexts()[0].pages())[0]; console.error('alert:', await p.textContent('.pn-alert').catch(() => 'none'), p.url()); await p.screenshot({ path: OUT + '/failed.png', fullPage: true }); } catch {}
  process.exit(1);
});
