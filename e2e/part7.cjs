// End-to-end test of Part 7 (seller inventory: channels, items, mark as sold, undo, sold tab,
// bulk actions, CSV import/export, dashboard channel cards, reports). Start the app, then:
//   BASE_URL=http://localhost:3000 node e2e/part7.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = process.env.SHOTS_DIR || path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const B = process.env.BASE_URL || 'http://localhost:3000';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  const step = (s) => console.log('✓', s);
  const pick = async (sel, label) => {
    const v = await page.$eval(sel, (s, l) => { const o = [...s.options].find((o) => o.textContent.includes(l)); if (!o) throw new Error('no option ' + l); return o.value; }, label);
    await page.selectOption(sel, v);
  };
  const expectText = async (p, text, ms = 10000) => { await p.waitForSelector(`text=${text}`, { timeout: ms }); };
  const must = (cond, msg) => { if (!cond) throw new Error(msg); };

  const stamp = Date.now();
  const email = `p7${stamp}@paynora.test`, password = 'Paynora2026secure';
  await page.goto(B + '/signup');
  await page.fill('#name', 'Shelf Seller'); await page.fill('#email', email); await page.fill('#password', password);
  await page.click('button:has-text("Create account")'); await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Garage Finds'); await page.click('button:has-text("Create company")'); await page.waitForURL('**/dashboard**');
  step('signed up (USD company)');

  // ---------------------------------------------------------------- sales channels
  await page.click('nav >> text=Inventory'); await page.waitForURL('**/inventory');
  await expectText(page, 'Add the places you sell');
  await page.goto(B + '/inventory/channels');
  const addChannel = async (name, pct, fixed, deposit) => {
    const f = page.locator('[data-testid="channel-form-new"]');
    await f.locator('input[name="name"]').fill(name);
    await f.locator('input[name="feePercent"]').fill(pct);
    await f.locator('input[name="feeFixed"]').fill(fixed);
    if (deposit) await f.locator('select[name="deposit"]').selectOption(deposit);
    await f.locator('button:has-text("Add channel")').click();
    await expectText(page, `Added ${name}`);
  };
  await addChannel('eBay', '13.25', '0.30', 'owed');
  await addChannel('Facebook', '', '', '');
  await addChannel('Car boot', '', '', '');
  await page.reload();
  must((await page.locator('[data-testid="channel-row"]').count()) === 3, 'three channels');
  must((await page.textContent('[data-testid="channel-list"]')).includes('money to Owed by eBay'), 'eBay owed account');
  // Delete the unused one, move Facebook to the top.
  await page.locator('[data-testid="channel-row"]:has-text("Car boot") button:has-text("Delete")').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="channel-row"]').length === 2);
  await page.locator('[data-testid="channel-row"]:has-text("Facebook") button:has-text("Up")').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="channel-row"] h3')?.textContent === 'Facebook');
  await shot(page, '110-channels'); step('channels: eBay (13.25% + $0.30, owed account), Facebook; delete and reorder work');

  // ---------------------------------------------------------------- add an item
  await page.goto(B + '/inventory/new');
  await page.fill('#f-name', 'Nike Air Max 90 Red');
  await page.fill('#f-nicknames', 'red nike 10, am90');
  await page.fill('#f-sku', 'NK-AM90-10');
  await page.fill('#f-category', 'Shoes'); await page.fill('#f-brand', 'Nike');
  await page.selectOption('#f-condition', 'USED');
  await page.fill('#f-purchaseCost', '25'); await page.fill('#f-retailPrice', '130'); await page.fill('#f-salesPrice', '75'); await page.fill('#f-minPrice', '60');
  await page.fill('#f-location', 'Garage – Shelf B3');
  await page.check('label:has-text("eBay") input[name="channel"]');
  await page.click('button:has-text("Add item")');
  await page.waitForURL(/\/inventory\/c[^/?]+\?created=1/);
  const itemUrl = page.url().split('?')[0];
  await expectText(page, 'Item added');
  must((await page.textContent('[data-status]')) === 'Listed', 'status listed');
  step('item added: 1 in stock at $25, listed on eBay');

  // A second item, not listed, to check filters and bulk actions.
  await page.goto(B + '/inventory/new');
  await page.fill('#f-name', 'Lego Castle 10305'); await page.fill('#f-quantity', '3'); await page.fill('#f-purchaseCost', '200'); await page.fill('#f-salesPrice', '350');
  await page.fill('#f-location', 'Office – Bin 4');
  await page.click('button:has-text("Add item")'); await page.waitForURL(/created=1/);

  await page.goto(B + '/inventory');
  const cards = await page.textContent('[data-testid="inventory-cards"]');
  must(cards.includes('625.00'), 'stock value at cost 25 + 600: ' + cards);
  must(cards.includes('1,125.00'), 'value at asking 75 + 1050');
  await page.fill('input[name="q"]', 'am90'); await page.press('input[name="q"]', 'Enter');
  await page.waitForURL(/q=am90/);
  must((await page.locator('[data-testid="inventory-table"] tbody tr').count()) === 1, 'nickname search finds one');
  await page.goto(B + '/inventory?view=not-listed');
  must((await page.textContent('[data-testid="inventory-table"]')).includes('Lego Castle'), 'not-listed filter');
  await shot(page, '111-inventory'); step('inventory cards, nickname search and "not listed" filter');

  // Bulk: list the Lego set on Facebook.
  await page.goto(B + '/inventory');
  await page.check('tr:has-text("Lego Castle") input[name="ids"]');
  await page.selectOption('#bulk-op', 'list'); await pick('#bulk-ch', 'Facebook');
  await page.click('button:has-text("Apply to ticked")');
  await expectText(page, 'Updated 1 item');
  await page.goto(B + '/inventory?view=not-listed');
  await expectText(page, 'Nothing matches');
  step('bulk action listed the ticked item');

  // ---------------------------------------------------------------- mark as sold
  await page.goto(itemUrl);
  await pick('#s-channel', 'eBay');
  await page.fill('#s-price', '80'); await page.fill('#s-shipc', '10'); await page.fill('#s-shipp', '8');
  await page.fill('#s-buyer', 'sneakerhead22'); await page.fill('#s-order', '12-34567');
  must((await page.getAttribute('#s-fees', 'placeholder')) === '12.23', 'fee hint');
  must((await page.textContent('[data-testid="sale-profit"]')) === '44.77', 'profit preview matches what gets recorded');
  await page.click('button:has-text("Mark as sold")');
  await page.waitForSelector('[data-testid="sold-banner"]');
  // Fee: (80 + 10 shipping) × 13.25% = 11.925 → 11.93, + 0.30 = 12.23 (shown as the hint before saving).
  // Profit: 80 + 10 − 12.23 − 8 shipping paid − 25 cost = 44.77
  must((await page.textContent('[data-testid="sold-banner"]')).includes('44.77'), 'profit 44.77');
  must((await page.textContent('[data-status]')) === 'Sold', 'status sold');
  await shot(page, '112-sold'); step('marked as sold on eBay: fees 12.23 taken off, profit $44.77');

  await page.goto(B + '/inventory/sold');
  must((await page.textContent('[data-testid="sold-table"]')).includes('sneakerhead22'), 'sold row');
  must((await page.textContent('[data-testid="sold-totals"]')).includes('44.77'), 'sold totals profit');
  const csvText = await (await page.request.get(B + '/inventory/sold/csv')).text();
  must(csvText.startsWith('Sold at,Item') && csvText.includes('12-34567') && csvText.includes('44.77'), 'sold CSV: ' + csvText);
  step('Sold tab and its CSV export');

  // Undo it, then sell below the lowest price on Facebook.
  await page.goto(itemUrl);
  await page.click('[data-testid="item-sales"] button:has-text("Undo")');
  await page.waitForFunction(() => document.querySelector('[data-status]')?.textContent === 'Listed');
  await page.reload();
  await pick('#s-channel', 'Facebook'); await page.fill('#s-price', '50');
  await page.click('button:has-text("Mark as sold")');
  await page.waitForSelector('[data-testid="sold-banner"]');
  await expectText(page, 'below your lowest price');
  step('undo puts it back in stock; selling under the lowest price warns');

  // Sell one Lego set on eBay too, so two channel cards have numbers.
  await page.goto(B + '/inventory?q=lego');
  await page.click('tr:has-text("Lego Castle") a:has-text("Mark as sold")'); await page.waitForURL(/inventory\/c[^#]+#sell$/);
  await pick('#s-channel', 'eBay');
  // Quantity drives the total: 2 × 350.00 = 700.00, and the cost of 2 at 200.00.
  await page.fill('#s-qty', '2');
  must((await page.textContent('[data-testid="sale-total"]')) === '700.00', 'total follows quantity');
  await page.fill('#s-qty', '5');
  await expectText(page, 'Only 3 in stock');
  // A bundle: 2 sets for one price of 650.00 (325.00 each), instead of 2 × 350.00.
  await page.fill('#s-qty', '2');
  await page.click('[data-testid="bundle-toggle"]');
  await page.fill('#s-lot', '650');
  must((await page.textContent('[data-testid="sale-total"]')) === '650.00', 'bundle total');
  await expectText(page, 'works out at 325.00 each');
  // Fee: 650 × 13.25% = 86.125 → 86.13, + 0.30 = 86.43. Cost: 2 × 200.00. Profit: 650 − 86.43 − 400 = 163.57.
  must((await page.textContent('[data-testid="sale-profit"]')) === '163.57', 'bundle profit');
  await page.click('button:has-text("Mark as sold")');
  await page.waitForSelector('[data-testid="sold-banner"]');
  must((await page.textContent('[data-testid="sold-banner"]')).includes('Sold 2 on eBay for $650.00 ($325.00 each)') && (await page.textContent('[data-testid="sold-banner"]')).includes('163.57'), 'bundle recorded');

  // ---------------------------------------------------------------- dashboard channel cards
  await page.goto(B + '/dashboard');
  await page.waitForSelector('[data-testid="channel-cards"]');
  const ch = await page.textContent('[data-testid="channel-cards"]');
  must(ch.includes('eBay') && ch.includes('Facebook'), 'channel cards');
  must(ch.includes('650.00') && ch.includes('50.00'), 'card totals: ' + ch);
  must((await page.textContent('[data-testid="owed-card"]')).includes('eBay'), 'owed by eBay');
  must((await page.textContent('[data-testid="best-channel"]')).includes('eBay'), 'best channel');
  await page.waitForSelector('[data-testid="channel-compare"]');
  await shot(page, '113-dashboard-channels');
  await page.click('text=Show, hide or reorder cards');
  await page.locator('details li:has-text("Facebook") button:has-text("Hide")').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="channel-card"]').length === 1);
  await page.locator('details li:has-text("Facebook") button:has-text("Show")').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="channel-card"]').length === 2);
  await page.click('[data-testid="period-picker"] >> text=This year'); await page.waitForURL(/period=year/);
  step('dashboard: a card per channel, comparison, best channel, owed by eBay, hide/show, period picker');

  // ---------------------------------------------------------------- reports
  await page.goto(B + '/inventory/reports');
  must((await page.textContent('[data-testid="report-by-channel"]')).includes('eBay'), 'profit by channel');
  must((await page.textContent('[data-testid="report-by-location"]')).includes('Office – Bin 4'), 'stock by location');
  await shot(page, '114-reports'); step('inventory reports');

  // ---------------------------------------------------------------- CSV import / export
  await page.goto(B + '/inventory/import');
  const ex = await page.request.get(B + '/inventory/example.csv');
  must(ex.status() === 200, 'example csv');
  const file = path.join(OUT, 'p7-import.csv');
  fs.writeFileSync(file, (await ex.text()) + 'Broken row,,,,,,,1,abc,,,,,,,,\n');
  await page.setInputFiles('#imp-file', file);
  await page.click('button:has-text("Check file")');
  await page.waitForSelector('[data-testid="import-preview"]');
  must((await page.textContent('[data-testid="import-summary"]')).includes('2 of 3'), 'two good rows of three');
  must((await page.textContent('[data-testid="import-preview"]')).includes("isn't a number"), 'bad row flagged');
  await shot(page, '115-import-preview');
  must((await page.textContent('[data-testid="import-summary"]')).includes('1 already exist'), 'Nike row matches the item added above');
  await page.click('button:has-text("Import 2 rows")');
  // The Nike row is skipped (same SKU as an existing item) and the broken row is left out.
  await expectText(page, 'Added 1 item, skipped 2. New channels: Amazon');
  await page.goto(B + '/inventory?q=ps5');
  must((await page.textContent('[data-testid="inventory-table"]')).includes('PS5 Slim Console'), 'imported item');
  const exp = await (await page.request.get(B + '/inventory/export')).text();
  must(exp.includes('PS5 Slim Console') && exp.includes('Lego Castle 10305'), 'export');
  step('CSV import (existing item skipped, bad row held back, new channel added) and export');

  // ---------------------------------------------------------------- write off, archive, delete
  await page.goto(B + '/inventory?q=lego');
  await page.click('tr:has-text("Lego Castle") a:has-text("Edit details")'); await page.waitForURL(/inventory\/c[^#]+#details$/);
  await page.selectOption('#wo-r', 'Damaged'); await page.fill('#wo-q', '1');
  await page.click('button:has-text("Write off")');
  await page.waitForFunction(() => document.querySelector('[data-status]')?.textContent === 'Sold'); // last one written off
  await page.click('button:has-text("Delete")');
  await expectText(page, "can't be deleted");
  await page.click('button:has-text("Archive")');
  await page.waitForFunction(() => document.querySelector('[data-status]')?.textContent === 'Archived');
  step('write-off posted; delete refused for an item with history; archive works');

  // A never-used item can be deleted.
  await page.goto(B + '/inventory/new'); await page.fill('#f-name', 'Mistake item'); await page.fill('#f-quantity', '0');
  await page.click('button:has-text("Add item")'); await page.waitForURL(/created=1/);
  await page.click('button:has-text("Delete")'); await page.waitForURL(/deleted=1/);
  step('an unused item was deleted');

  const real = errors.filter((e) => !/favicon|Failed to load resource: the server responded with a status of 4\d\d/.test(e));
  if (real.length) throw new Error('console errors: ' + real.join('\n'));
  await browser.close();
  console.log('Part 7 e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
