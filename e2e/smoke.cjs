// End-to-end smoke test of Part 1. Start the app, then: BASE_URL=http://localhost:3000 node e2e/smoke.cjs
const { chromium } = require('playwright');
const OUT = process.env.SHOTS_DIR || require('path').join(__dirname, 'screenshots');
require('fs').mkdirSync(OUT, { recursive: true });
const B = process.env.BASE_URL || 'http://localhost:3000';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  const step = (s) => console.log('✓', s);
  const email = `owner${Date.now()}@paynora.test`;
  const accountantEmail = `accountant${Date.now()}@paynora.test`;

  await page.goto(B + '/login'); await shot('01-login'); step('login page');
  await page.click('text=Create an account');
  await page.fill('#name', 'Awais Anwar'); await page.fill('#email', email); await page.fill('#password', 'onlyletterspassword');
  await page.click('button:has-text("Create account")');
  await page.waitForSelector('.pn-alert'); step('weak password rejected: ' + await page.textContent('.pn-alert'));
  await page.fill('#password', 'Paynora2026secure');
  await page.click('button:has-text("Create account")');
  await page.waitForURL('**/onboarding'); await shot('02-onboarding'); step('signup → onboarding');
  await page.fill('#name', 'Blue Harbor Cafe'); await page.selectOption('#industry', 'Restaurant');
  await page.click('button:has-text("Create company")');
  await page.waitForURL('**/dashboard**'); step('company created');

  // opening balance entry
  await page.goto(B + '/journal/new');
  const opt = async (i, label) => {
    const v = await page.$eval(`select[aria-label="Line ${i} account"]`, (s, l) => [...s.options].find(o => o.textContent.includes(l)).value, label);
    await page.selectOption(`select[aria-label="Line ${i} account"]`, v);
  };
  await page.fill('#date', '2026-11-01'); await page.fill('#memo', 'Opening balances');
  await opt(1, 'Business checking'); await page.fill('[aria-label="Line 1 debit"]', '25,000');
  await opt(2, "Owner's equity"); await page.fill('[aria-label="Line 2 credit"]', '24,000');
  await page.waitForSelector('text=Off by'); step('live off-by warning shown');
  if (!(await page.isDisabled('button:has-text("Post entry")'))) throw new Error('post enabled while unbalanced');
  await page.fill('[aria-label="Line 2 credit"]', '25,000');
  await page.waitForSelector('text=Balanced'); await shot('03-new-entry');
  await page.click('button:has-text("Post entry")');
  await page.waitForURL('**/journal/*?posted=1'); await shot('04-entry'); step('entry #1 posted');

  // a few more entries
  const post = async (date, memo, lines) => {
    await page.goto(B + '/journal/new'); await page.fill('#date', date); await page.fill('#memo', memo);
    for (let i = 0; i < lines.length; i++) {
      if (i >= 2) await page.click('text=+ Add line');
      await opt(i + 1, lines[i][0]);
      await page.fill(`[aria-label="Line ${i + 1} ${lines[i][1]}"]`, lines[i][2]);
    }
    await page.click('button:has-text("Post entry")'); await page.waitForURL('**/journal/*?posted=1');
  };
  await post('2026-11-05', 'Food sales week 1', [['Business checking', 'debit', '6,420.50'], ['Food sales', 'credit', '5,100.00'], ['Beverage sales', 'credit', '1,320.50']]);
  await post('2026-11-07', 'November rent', [['Rent', 'debit', '3,200'], ['Business checking', 'credit', '3,200']]);
  await post('2026-12-02', 'Produce delivery', [['Food costs', 'debit', '1,145.75'], ['Credit card', 'credit', '1,145.75']]);
  await post('2026-12-03', 'Software (posted by mistake)', [['Software', 'debit', '99'], ['Business checking', 'credit', '99']]);
  step('4 more entries posted');
  // reverse the last one
  page.once('dialog', (d) => d.accept());
  await page.click('button:has-text("Reverse entry")');
  await page.waitForURL('**?reversed=1'); await shot('05-reversal'); step('entry reversed');

  await page.goto(B + '/dashboard'); await shot('06-dashboard'); step('dashboard');
  await page.goto(B + '/accounts'); await shot('07-accounts'); step('chart of accounts');
  await page.goto(B + '/accounts/new');
  await page.fill('#code', '6650'); await page.fill('#name', 'Cloud hosting'); await page.selectOption('#type', 'EXPENSE');
  await page.click('button:has-text("Create account")'); await page.waitForURL(/accounts\/c/); step('account created');
  await page.goto(B + '/journal'); await shot('08-journal'); step('journal list');
  await page.click('a:has-text("Business checking")').catch(() => {});
  await page.goto(B + '/reports/trial-balance'); await shot('09-trial-balance');
  if (!(await page.isVisible('text=Balanced'))) throw new Error('TB not balanced'); step('trial balance balanced');
  await page.goto(B + '/reports/profit-and-loss?from=2026-01-01&to=2026-12-31'); await shot('10-pnl'); step('P&L');
  await page.goto(B + '/reports/balance-sheet'); await shot('11-balance-sheet');
  if (!(await page.isVisible('text=Assets equal liabilities plus equity'))) throw new Error('BS not balanced'); step('balance sheet balanced');

  // lock date
  await page.goto(B + '/settings'); await page.fill('#lockDate', '2026-11-30'); await page.click('button:has-text("Save lock date")');
  await page.waitForSelector('text=Books closed through'); step('books closed through 2026-11-30');
  await page.goto(B + '/journal/new'); await page.fill('#date', '2026-11-15');
  await opt(1, 'Business checking'); await page.fill('[aria-label="Line 1 debit"]', '10');
  await opt(2, 'Food sales'); await page.fill('[aria-label="Line 2 credit"]', '10');
  await page.click('button:has-text("Post entry")'); await page.waitForSelector('.pn-alert');
  step('locked period refused: ' + (await page.textContent('.pn-alert')).slice(0, 70));
  await shot('12-locked');

  // team
  await page.goto(B + '/settings/team'); await page.fill('#email', accountantEmail); await page.selectOption('#role', 'ACCOUNTANT');
  await page.click('button:has-text("Send invite")'); await page.waitForSelector('text=Invite saved'); await shot('13-team'); step('accountant invited');
  await page.goto(B + '/audit'); await shot('14-audit'); step('audit log');

  // command palette
  await page.goto(B + '/dashboard', { waitUntil: 'networkidle' }); await page.keyboard.press('Control+k'); await page.waitForSelector('[role=dialog]'); await page.keyboard.type('balance');
  await shot('15-palette'); await page.keyboard.press('Enter'); await page.waitForURL(/reports/); step('⌘K palette navigates to ' + page.url().replace(B, ''));

  // log out, accountant signs up and lands in the company with limited rights
  await page.click('button:has-text("Log out")'); await page.waitForURL('**/login');
  await page.goto(B + '/signup'); await page.fill('#name', 'Sam Accountant'); await page.fill('#email', accountantEmail); await page.fill('#password', 'Ledger2026secure');
  await page.click('button:has-text("Create account")'); await page.waitForURL('**/dashboard**');
  step('invited accountant joined: ' + await page.textContent('header a[title="Switch company"]'));
  await page.goto(B + '/settings/team');
  if (await page.isVisible('#email')) throw new Error('accountant can invite'); step('accountant cannot manage team');
  await page.goto(B + '/journal/new'); step('accountant can post: ' + page.url().endsWith('/journal/new'));

  // dark mode screenshot
  await page.emulateMedia({ colorScheme: 'dark' }); await page.goto(B + '/dashboard'); await shot('16-dashboard-dark'); step('dark mode');
  // owner logs back in
  await page.click('button:has-text("Log out")');
  await page.fill('#email', email); await page.fill('#password', 'wrong-password-1'); await page.click('button:has-text("Log in")');
  await page.waitForSelector('.pn-alert'); step('wrong password refused');
  await page.fill('#password', 'Paynora2026secure'); await page.click('button:has-text("Log in")'); await page.waitForURL('**/dashboard'); step('owner logged back in');

  console.log('console errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
