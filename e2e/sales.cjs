// End-to-end test of Part 2 (sales and expenses). Start the app, then: BASE_URL=http://localhost:3000 node e2e/sales.cjs
const { chromium } = require('playwright');
const OUT = process.env.SHOTS_DIR || require('path').join(__dirname, 'screenshots');
require('fs').mkdirSync(OUT, { recursive: true });
const B = process.env.BASE_URL || 'http://localhost:3000';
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
  const text = async (sel) => (await page.textContent(sel)).replace(/\s+/g, ' ').trim();

  await page.goto(B + '/signup');
  await page.fill('#name', 'Sales Tester'); await page.fill('#email', `sales${Date.now()}@paynora.test`); await page.fill('#password', 'Paynora2026secure');
  await page.click('button:has-text("Create account")'); await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Northwind Studio'); await page.click('button:has-text("Create company")'); await page.waitForURL('**/dashboard**');
  step('signed up with a new company');

  // setup: tax rate, customer, product, vendor
  await page.goto(B + '/taxes'); await page.fill('#name', 'State tax'); await page.fill('#rate', '8.25');
  await page.click('button:has-text("Add tax rate")'); await page.waitForSelector('td:has-text("State tax")'); step('tax rate 8.25%');
  await page.goto(B + '/sales/customers/new'); await page.fill('#displayName', 'Acme Ltd'); await page.fill('#email', 'ap@acme.test'); await page.fill('#terms', '15');
  await page.click('button:has-text("Create customer")'); await page.waitForURL(/customers\/c/); step('customer created');
  await page.goto(B + '/sales/items/new'); await page.fill('#name', 'Design hour'); await page.fill('#salesPrice', '150');
  await page.click('button:has-text("Create")'); await page.waitForURL(/items\/c/); step('product created');
  await page.goto(B + '/expenses/vendors/new'); await page.fill('#displayName', 'Landlord LLC');
  await page.click('button:has-text("Create vendor")'); await page.waitForURL(/vendors\/c/); step('vendor created');

  // invoice: 10 h × 150 taxed + 120 untaxed travel
  await page.goto(B + '/sales/invoices/new');
  await pick('#customer', 'Acme Ltd'); await page.fill('#date', '2026-11-02');
  if ((await page.inputValue('#dueDate')) !== '2026-11-17') throw new Error('due date not from customer terms: ' + await page.inputValue('#dueDate'));
  await pick('[aria-label="Line 1 product"]', 'Design hour'); await page.fill('[aria-label="Line 1 quantity"]', '10');
  await pick('[aria-label="Line 2 product"]', 'Other income'); await page.fill('[aria-label="Line 2 description"]', 'Travel'); await page.fill('[aria-label="Line 2 rate"]', '120');
  await page.waitForSelector('dd:has-text("$1,743.75")'); await shot('20-new-invoice'); step('live totals: $1,743.75');
  await page.click('button:has-text("Save invoice")'); await page.waitForURL('**/sales/invoices/*?created=1');
  await shot('21-invoice'); step('invoice posted: ' + await text('h1'));
  const invoiceUrl = page.url().split('?')[0];

  // print view
  const [print] = await Promise.all([page.context().waitForEvent('page'), page.click('text=Print or save PDF')]);
  await print.waitForLoadState(); await print.screenshot({ path: `${OUT}/22-invoice-print.png`, fullPage: true }); await print.close(); step('print view');

  // part payment
  await page.click('a:has-text("Receive payment")'); await page.waitForURL(/payments\/new/);
  await page.fill('#date', '2026-11-20'); await page.fill('[aria-label^="Amount for INV-"]', '1,000');
  await page.waitForSelector('text=$1,000.00'); await shot('23-receive-payment');
  await page.click('button:has-text("Save payment")'); await page.waitForURL('**/sales/payments/*?created=1'); step('payment of 1,000 received');
  await page.goto(invoiceUrl);
  if (!(await page.isVisible('text=$743.75'))) throw new Error('balance due not 743.75'); step('invoice balance due $743.75 (' + await text('h1 + p, main .pn-badge >> nth=0') + ')');

  // bill and pay it; expense on card
  await page.goto(B + '/expenses/bills/new'); await pick('#party', 'Landlord LLC'); await page.fill('#date', '2026-11-01'); await page.fill('#reference', 'R-12');
  await pick('[aria-label="Line 1 category"]', 'Rent'); await page.fill('[aria-label="Line 1 amount"]', '2,000');
  await page.click('button:has-text("Save bill")'); await page.waitForURL('**/expenses/bills/*?created=1'); await shot('24-bill'); step('bill entered');
  await page.click('a:has-text("Pay bill")'); await page.waitForURL(/pay\/new/); await page.fill('#date', '2026-11-10');
  await page.click('button:has-text("Save bill payment")'); await page.waitForURL('**/expenses/payments/*?created=1'); step('bill paid in full');
  await page.goto(B + '/expenses/spend/new'); await pick('#account', 'Credit card'); await page.fill('#date', '2026-11-12');
  await pick('[aria-label="Line 1 category"]', 'Office'); await page.fill('[aria-label="Line 1 amount"]', '45.99');
  await page.click('button:has-text("Save expense")'); await page.waitForURL('**/expenses/spend/*?created=1'); step('card expense recorded');

  // reports and lists
  await page.goto(B + '/sales'); await shot('25-invoices'); step('invoice list');
  await page.goto(B + '/expenses?show=all'); await shot('26-bills'); step('bill list');
  await page.goto(B + '/reports/ar-aging'); await shot('27-ar-aging');
  if (!(await page.isVisible('td:has-text("Acme Ltd")'))) throw new Error('aging missing customer'); step('receivables aging');
  await page.goto(B + '/taxes'); await shot('28-taxes'); step('sales tax page');
  await page.goto(B + '/reports/trial-balance');
  if (!(await page.isVisible('text=Balanced'))) throw new Error('TB not balanced'); step('trial balance still balanced');

  // void flow: payment, then invoice
  await page.goto(B + '/sales/payments'); await page.click('tbody a >> nth=0');
  page.once('dialog', (d) => d.accept()); await page.click('button:has-text("Void payment")'); await page.waitForURL('**?voided=1'); step('payment voided');
  await page.goto(invoiceUrl); page.once('dialog', (d) => d.accept()); await page.click('button:has-text("Void invoice")'); await page.waitForURL('**?voided=1');
  await shot('29-invoice-void'); step('invoice voided');
  await page.goto(B + '/reports/trial-balance');
  if (!(await page.isVisible('text=Balanced'))) throw new Error('TB not balanced after voids'); step('trial balance balanced after voids');
  await page.goto(B + '/dashboard'); await shot('30-dashboard'); step('dashboard');

  console.log('console errors:', errors.length ? errors : 'none');
  await browser.close();
  if (errors.length) process.exit(1);
})().catch(async (e) => { console.error('FAILED:', e.message); try { const p = (await globalThis.__b.contexts()[0].pages())[0]; console.error('alert:', await p.textContent('.pn-alert').catch(() => 'none'), p.url()); await p.screenshot({ path: OUT + '/failed.png', fullPage: true }); } catch {} process.exit(1); });
