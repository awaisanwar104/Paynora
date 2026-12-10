// End-to-end test of Part 5 (documents, recurring, tags, budgets, stock, currencies, assets,
// two-step login, imports, mileage, reports). Start the app, then:
//   BASE_URL=http://localhost:3000 node e2e/part5.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const OUT = process.env.SHOTS_DIR || path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const B = process.env.BASE_URL || 'http://localhost:3000';

// RFC 6238 TOTP, to act as the authenticator app.
function totp(secretB32, t = Date.now()) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secretB32.replace(/\s|=/g, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = crypto.createHmac('sha1', key).update(msg).digest(); const o = h[19] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage(); globalThis.__page = page;
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  const step = (s) => console.log('✓', s);
  const pick = async (sel, label) => {
    const v = await page.$eval(sel, (s, l) => { const o = [...s.options].find((o) => o.textContent.includes(l)); if (!o) throw new Error('no option ' + l); return o.value; }, label);
    await page.selectOption(sel, v);
  };
  const expectText = async (text, ms = 10000) => { await page.waitForSelector(`text=${text}`, { timeout: ms }); };
  const body = () => page.textContent('main');
  const onHand = async (url, want) => {
    await page.goto(url);
    const v = (await page.textContent('dt:has-text("On hand") + dd')).split('·')[0].trim();
    if (v !== want) throw new Error(`on hand ${v}, expected ${want}`);
  };

  const email = `p5${Date.now()}@paynora.test`, password = 'Paynora2026secure';
  await page.goto(B + '/signup');
  await page.fill('#name', 'Books Tester'); await page.fill('#email', email); await page.fill('#password', password);
  await page.click('button:has-text("Create account")'); await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Harbor Goods'); await page.click('button:has-text("Create company")'); await page.waitForURL('**/dashboard**');
  step('signed up (USD company)');

  // ---------------------------------------------------------------- classes, currencies
  await page.goto(B + '/settings/tracking');
  await page.fill('#new-class', 'Retail'); await page.click('form:has(#new-class) button:has-text("Add")'); await expectText('Added class');
  await page.fill('#new-location', 'Downtown'); await page.click('form:has(#new-location) button:has-text("Add")'); await expectText('Added location');
  step('class Retail and location Downtown added');
  await page.goto(B + '/settings/currencies');
  await page.fill('#fx-cur', 'EUR'); await page.fill('#fx-rate', '1.10'); await page.click('button:has-text("Save rate")'); await expectText('Rate saved');
  await shot('80-currencies'); step('EUR rate 1.10 saved');

  // ---------------------------------------------------------------- contacts and stock
  await page.goto(B + '/sales/customers/new'); await page.fill('#displayName', 'Acme Ltd'); await page.click('button:has-text("Create customer")'); await page.waitForURL(/customers\/c/);
  await page.goto(B + '/sales/customers/new'); await page.fill('#displayName', 'Berlin GmbH'); await page.fill('#currency', 'EUR'); await page.click('button:has-text("Create customer")'); await page.waitForURL(/customers\/c/);
  await page.goto(B + '/expenses/vendors/new'); await page.fill('#displayName', 'Parts Co'); await page.click('button:has-text("Create vendor")'); await page.waitForURL(/vendors\/c/);
  step('customers Acme (USD), Berlin GmbH (EUR) and vendor Parts Co');

  await page.goto(B + '/sales/items/new');
  await page.fill('#name', 'Widget'); await page.selectOption('#type', 'INVENTORY'); await page.fill('#salesPrice', '50'); await page.fill('#purchaseCost', '20'); await page.fill('#reorderPoint', '5');
  await page.click('button:has-text("Create")'); await page.waitForURL(/items\/c/);
  const itemUrl = page.url().split('?')[0];
  await page.fill('#counted', '10'); await page.click('button:has-text("Save adjustment")'); await page.waitForTimeout(800); await onHand(itemUrl, '10');
  await shot('81-stock'); step('inventory item Widget counted in at 10 × 20.00');

  // ---------------------------------------------------------------- estimate → invoice
  await page.goto(B + '/sales/estimates/new');
  await pick('#customer', 'Acme Ltd'); await pick('[aria-label="Line 1 product"]', 'Widget'); await page.fill('[aria-label="Line 1 quantity"]', '3');
  await page.click('button:has-text("Save estimate")'); await page.waitForURL(/estimates\/c/);
  await page.click('button:has-text("Accepted")'); await expectText('Accepted');
  await page.click('button:has-text("Create invoice")'); await page.waitForURL(/invoices\/c/);
  const invoiceUrl = page.url().split('?')[0];
  if (!(await body()).includes('$150.00')) throw new Error('invoice total wrong');
  await shot('82-invoice-from-estimate'); step('estimate for 3 widgets accepted and turned into a 150.00 invoice');

  // ---------------------------------------------------------------- sales receipt, credit note
  await page.goto(B + '/sales/receipts/new');
  await pick('#customer', 'Acme Ltd'); await pick('[aria-label="Line 1 product"]', 'Widget'); await page.fill('[aria-label="Line 1 quantity"]', '1');
  await page.click('button:has-text("Save sales receipt")'); await page.waitForURL(/receipts\/c/);
  step('sales receipt for 1 widget (cash sale)');
  await onHand(itemUrl, '6'); step('stock now 6: 10 − 3 invoiced − 1 sold');

  await page.goto(B + '/sales/credits/new');
  await pick('#customer', 'Acme Ltd'); await pick('[aria-label="Line 1 product"]', '4000 Sales'); await page.fill('[aria-label="Line 1 description"]', 'Goodwill'); await page.fill('[aria-label="Line 1 rate"]', '25');
  await page.click('button:has-text("Save credit note")'); await page.waitForURL(/credits\/c/);
  await page.fill('input[name^="amt_"]', '25'); await page.click('button:has-text("Apply credit")'); await expectText('0.00 USD unused');
  await page.goto(invoiceUrl); if (!(await body()).includes('$125.00')) throw new Error('invoice balance after credit should be 125.00');
  await shot('83-credit-applied'); step('credit note 25.00 applied; invoice balance 125.00');

  // ---------------------------------------------------------------- foreign currency invoice
  await page.goto(B + '/sales/invoices/new');
  await pick('#customer', 'Berlin GmbH'); await pick('[aria-label="Line 1 product"]', '4100 Services'); await page.fill('[aria-label="Line 1 description"]', 'Consulting'); await page.fill('[aria-label="Line 1 rate"]', '100');
  await expectText('Blank uses the saved rate (1.10');
  await page.click('button:has-text("Save invoice")'); await page.waitForURL(/invoices\/c/);
  const t = await body(); if (!t.includes('€100.00') || !t.includes('110.00')) throw new Error('EUR invoice wrong: ' + t.slice(0, 800));
  await shot('84-eur-invoice'); step('EUR 100.00 invoice at 1.10 = USD 110.00 in the books');

  // ---------------------------------------------------------------- purchase order → bill
  await page.goto(B + '/expenses/purchase-orders/new');
  await pick('#party', 'Parts Co'); await pick('[aria-label="Line 1 category"]', 'Widget'); await page.fill('[aria-label="Line 1 quantity"]', '5'); await page.fill('[aria-label="Line 1 unit cost"]', '20');
  await page.click('button:has-text("Save purchase order")'); await page.waitForURL(/purchase-orders\/c/);
  await page.click('button:has-text("Create bill")'); await page.waitForURL(/bills\/c/);
  if (!(await body()).includes('$100.00')) throw new Error('bill from PO wrong');
  await onHand(itemUrl, '11');
  await shot('85-po-billed'); step('PO for 5 widgets billed (100.00); stock back to 11');

  // ---------------------------------------------------------------- recurring journal
  await page.goto(B + '/recurring/new/journal');
  await page.fill('#name', 'Monthly rent accrual');
  await pick('[aria-label="Line 1 account"]', 'Rent'); await page.fill('[aria-label="Line 1 debit"]', '1000');
  await pick('[aria-label="Line 1 class"]', 'Retail');
  await pick('[aria-label="Line 2 account"]', 'Accounts payable'); await page.fill('[aria-label="Line 2 credit"]', '1000');
  await page.click('button:has-text("Save recurring entry")'); await page.waitForURL('**/recurring?created=1');
  await page.click('button:has-text("Run due templates now")'); await expectText('Created 1 document');
  await shot('86-recurring'); step('recurring journal saved and run: 1 entry created, next one next month');

  await page.goto(B + '/reports/pl-by-class?preset=this-year');
  if (!(await body()).includes('Retail') || !(await body()).includes('1,000.00')) throw new Error('P&L by class missing Retail 1,000');
  step('P&L by class shows Retail rent 1,000.00');

  // ---------------------------------------------------------------- budget
  await page.goto(B + '/settings/budgets/new');
  await page.fill('#b-name', 'Plan'); 
  const rentRow = page.locator('tr', { hasText: 'Rent' }).first();
  await rentRow.locator('input').nth(1).fill('900'); await rentRow.locator('button:has-text("Fill")').click();
  await page.click('button:has-text("Save budget")'); await page.waitForURL('**/settings/budgets/**?saved=1');
  await page.click('a:has-text("Budget vs actual")'); await page.waitForURL('**/reports/budget-vs-actual**');
  if (!(await body()).includes('10,800.00')) throw new Error('budget total 10,800 missing');
  await shot('87-budget-vs-actual'); step('budget of 900/month for rent; Budget vs actual shows 10,800.00 for the year');

  // ---------------------------------------------------------------- fixed asset
  await page.goto(B + '/assets/new');
  await page.fill('#name', 'Van'); await page.fill('#purchaseDate', '2026-01-15'); await page.fill('#cost', '12000'); await page.fill('#lifeYears', '5');
  await page.click('button:has-text("Save asset")'); await page.waitForURL(/assets\/c/);
  await page.goto(B + '/assets?through=2026-06-30'); await expectText('Post depreciation through');
  await page.click('button:has-text("Post depreciation through")'); await expectText('Posted depreciation');
  await page.reload(); if (!(await body()).includes('1,200.00')) throw new Error('6 months × 200 = 1,200 expected');
  await shot('88-assets'); step('van 12,000 over 5 years: 6 months depreciation 1,200.00 posted');

  // ---------------------------------------------------------------- mileage
  await page.goto(B + '/mileage');
  await page.fill('#m-rate', '0.70'); await page.click('button:has-text("Save rate")'); await expectText('Saved.');
  await page.fill('#t-purpose', 'Client visit'); await page.fill('#t-dist', '42.5'); await page.click('button:has-text("Log trip")'); await expectText('Trip logged');
  await page.reload(); if (!(await body()).includes('$29.75')) throw new Error('mileage amount wrong');
  await shot('89-mileage'); step('42.5 mi × 0.70 = 29.75 logged');

  // ---------------------------------------------------------------- CSV import
  const csv = path.join(os.tmpdir(), `p5-${Date.now()}.csv`);
  fs.writeFileSync(csv, 'Name,Email,Terms\nOrion Ltd,ap@orion.test,30\nAcme Ltd,,\nVega Inc,not-an-email,\nLyra LLC,,15\n');
  await page.goto(B + '/settings/import');
  await page.setInputFiles('#imp-file', csv); await page.click('button:has-text("Check file")'); await expectText('rows are ready');
  if (!(await body()).includes('Already exists') || !(await body()).includes("doesn't look right")) throw new Error('import checks missing');
  await shot('90-import-preview');
  await page.click('button:has-text("Import 2 customers")'); await expectText('Imported 2 customers');
  step('CSV import: 2 imported, duplicate Acme and a bad email skipped');

  // ---------------------------------------------------------------- reports
  for (const k of ['sales-by-item', 'inventory-valuation', 'open-invoices', 'unpaid-bills', 'customer-balances', 'vendor-balances', 'open-purchase-orders', 'estimates', 'transaction-list', 'fixed-asset-register', 'mileage-log', 'pl-by-location']) {
    const r = await page.goto(`${B}/reports/${k}?preset=this-year`);
    if (r.status() !== 200) throw new Error(`report ${k} → ${r.status()}`);
  }
  await page.goto(B + '/reports/inventory-valuation'); if (!(await body()).includes('220.00')) throw new Error('inventory valuation 11 × 20 = 220 expected');
  await shot('91-inventory-valuation'); step('12 new reports open; inventory valued at 220.00 (11 × 20)');

  // ---------------------------------------------------------------- statement, dashboard
  await page.goto(B + '/sales/customers'); await page.click('a:has-text("Acme Ltd")'); await page.click('a:has-text("Statement")'); await expectText('Statement');
  step('customer statement opens');

  // ---------------------------------------------------------------- two-step login
  await page.goto(B + '/settings/security');
  await page.click('button:has-text("Set up two-step login")'); await page.waitForSelector('img[alt^="QR code"]');
  const secret = (await page.textContent('code')).replace(/\s/g, '');
  await page.fill('#tf-code', totp(secret)); await page.click('button:has-text("Turn on")'); await expectText('Save these recovery codes');
  const codes = await page.$$eval('ul li', (li) => li.map((x) => x.textContent));
  await shot('92-2fa-codes'); step(`two-step login on; ${codes.length} recovery codes shown`);
  await page.goto(B + '/dashboard'); await page.click('button:has-text("Log out")'); await page.waitForURL('**/login');
  await page.fill('#email', email); await page.fill('#password', password); await page.click('button:has-text("Log in")');
  await page.waitForURL('**/login/verify');
  await page.fill('#code', '000000'); await page.click('button:has-text("Continue")'); await expectText("That code didn't work");
  await page.fill('#code', codes[0]); await page.click('button:has-text("Continue")'); await page.waitForURL('**/dashboard**');
  await shot('93-dashboard'); step('log in asks for a code; wrong code refused; recovery code accepted');

  const bad = errors.filter((e) => !/favicon|Failed to load resource.*404/.test(e));
  if (bad.length) throw new Error('console errors:\n' + bad.join('\n'));
  console.log('\nAll Part 5 checks passed.');
  await browser.close();
})().catch(async (e) => {
  console.error('✗', e.message);
  const p = globalThis.__page;
  if (p) { console.error('at', p.url()); console.error(((await p.textContent('main').catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 1500)); await p.screenshot({ path: `${OUT}/failure.png`, fullPage: true }).catch(() => {}); }
  process.exit(1);
});
