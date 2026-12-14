// End-to-end test of Part 6 (email with no provider set, customer link, attachments, password reset
// links, daily rates screen). Start the app, then:
//   BASE_URL=http://localhost:3000 node e2e/part6.cjs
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
  const linkIn = (s, re) => { const m = s.match(re); if (!m) throw new Error('no link in: ' + s); return m[0]; };

  const stamp = Date.now();
  const email = `p6${stamp}@paynora.test`, password = 'Paynora2026secure';
  await page.goto(B + '/signup');
  await page.fill('#name', 'Books Tester'); await page.fill('#email', email); await page.fill('#password', password);
  await page.click('button:has-text("Create account")'); await page.waitForURL('**/onboarding');
  await page.fill('#name', 'Harbor Goods'); await page.click('button:has-text("Create company")'); await page.waitForURL('**/dashboard**');
  step('signed up (USD company)');

  // ---------------------------------------------------------------- daily rates screen
  await page.goto(B + '/settings/currencies');
  await expectText(page, 'Daily reference rates');
  await page.click('button:has-text("Update every day")'); await expectText(page, 'Stop daily updates');
  await shot(page, '100-daily-rates'); step('daily rate updates turned on');

  // ---------------------------------------------------------------- invoice by email (no provider)
  await page.goto(B + '/sales/customers/new'); await page.fill('#displayName', 'Acme Ltd'); await page.fill('#email', 'ap@acme.test');
  await page.click('button:has-text("Create customer")'); await page.waitForURL(/customers\/c/);
  const customerUrl = page.url().split('?')[0];
  await page.goto(B + '/sales/invoices/new');
  await pick('#customer', 'Acme Ltd'); await pick('[aria-label="Line 1 product"]', '4100 Services'); await page.fill('[aria-label="Line 1 description"]', 'Consulting'); await page.fill('[aria-label="Line 1 rate"]', '250');
  await page.click('button:has-text("Save invoice")'); await page.waitForURL(/invoices\/c/);
  const invoiceUrl = page.url().split('?')[0];
  if ((await page.inputValue('#em-to')) !== 'ap@acme.test') throw new Error('email not prefilled');
  await page.fill('#em-note', 'Thanks for your business.');
  await page.click('button:has-text("Email invoice")');
  await expectText(page, "Email isn't set up yet");
  const sentMsg = await page.textContent('[role="status"]:has-text("Email isn\'t set up yet")');
  const portalInvoice = linkIn(sentMsg, /https?:\/\/\S+\/portal\/[\w-]+\/invoices\/[\w-]+/);
  await page.reload(); await page.waitForSelector('button:has-text("Send reminder")');
  await shot(page, '101-invoice-emailed'); step('invoice "emailed": logged, customer link handed back, reminder button shown');

  // ---------------------------------------------------------------- attachments
  const pdf = path.join(OUT, 'p6-contract.pdf');
  fs.writeFileSync(pdf, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
  await page.setInputFiles('[data-testid="attachments"] input[type="file"]', pdf);
  await page.click('[data-testid="attachments"] button:has-text("Attach")');
  await expectText(page, 'Attached p6-contract.pdf');
  await page.reload();
  const href = await page.getAttribute('[data-testid="attachments"] a:has-text("p6-contract.pdf")', 'href');
  const dl = await page.request.get(B + href);
  if (dl.status() !== 200 || dl.headers()['content-type'] !== 'application/pdf' || !dl.headers()['content-security-policy'].includes('sandbox')) throw new Error('attachment download wrong');
  const exe = path.join(OUT, 'p6-tool.exe'); fs.writeFileSync(exe, 'MZ');
  await page.setInputFiles('[data-testid="attachments"] input[type="file"]', exe);
  await page.click('[data-testid="attachments"] button:has-text("Attach")');
  await expectText(page, 'Attach a PDF, image');
  await shot(page, '102-attachments'); step('PDF attached and served sandboxed; .exe refused');

  // journal entry attachment, then remove it
  const je = await page.getAttribute('a:has-text("View journal entry")', 'href');
  await page.goto(B + je);
  await page.setInputFiles('[data-testid="attachments"] input[type="file"]', pdf);
  await page.click('[data-testid="attachments"] button:has-text("Attach")'); await expectText(page, 'Attached p6-contract.pdf');
  await page.reload(); await page.click('[data-testid="attachments"] button:has-text("Remove")'); await expectText(page, 'No files attached.');
  step('attached to and removed from the journal entry');

  // ---------------------------------------------------------------- customer link (no login)
  const guest = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const g = await guest.newPage();
  await g.goto(portalInvoice);
  await expectText(g, 'Acme Ltd'); await expectText(g, '250.00');
  const portalHome = portalInvoice.replace(/\/invoices\/.*/, '');
  await g.goto(portalHome); await expectText(g, 'Your invoices'); await expectText(g, 'Balance due');
  await shot(g, '103-portal');
  await g.goto(portalHome + '/statement'); await expectText(g, 'Consulting').catch(() => expectText(g, 'Invoice'));
  await shot(g, '104-portal-statement');
  const robots = await g.getAttribute('meta[name="robots"]', 'content');
  if (!robots || !robots.includes('noindex')) throw new Error('portal must be noindex');
  step('customer sees invoice, balance and statement without logging in');

  await page.goto(customerUrl);
  const shown = (await page.textContent('[data-testid="portal-link"]')).trim();
  if (!portalHome.endsWith(shown.replace(/^.*\/portal\//, '/portal/'))) throw new Error(`customer page shows ${shown}, expected ${portalHome}`);
  await page.fill('#st-to', 'ap@acme.test'); await page.click('button:has-text("Email statement")'); await expectText(page, "Email isn't set up yet");
  await page.click('button:has-text("New link")'); await page.waitForTimeout(1000); await page.reload();
  const fresh = (await page.textContent('[data-testid="portal-link"]')).trim();
  if (fresh === shown) throw new Error('link not replaced');
  const old = await g.goto(portalHome); if (old.status() !== 404) throw new Error('old link still works: ' + old.status());
  await shot(page, '105-customer-link'); step('statement "emailed"; new link made and the old one stops working');

  // ---------------------------------------------------------------- invite and reset link
  const mate = `mate${stamp}@paynora.test`;
  await page.goto(B + '/settings/team');
  await page.fill('#email', mate); await page.selectOption('#role', 'STANDARD'); await page.click('button:has-text("Send invite")');
  await expectText(page, 'Invite saved');
  const inviteMsg = await page.textContent('[role="status"]:has-text("Invite saved")');
  const signupLink = linkIn(inviteMsg, /https?:\/\/\S+\/signup\?email=\S+/);
  const m = await browser.newContext(); const mp = await m.newPage();
  await mp.goto(signupLink);
  if ((await mp.inputValue('#email')) !== mate) throw new Error('signup email not prefilled');
  await mp.fill('#name', 'Mate'); await mp.fill('#password', 'FirstPassword1'); await mp.click('button:has-text("Create account")');
  await mp.waitForURL(/dashboard|onboarding/);
  await m.close();
  step('teammate signed up from the invite link');

  await page.goto(B + '/settings/team');
  await page.click(`tr:has-text("${mate}") button:has-text("Password reset link")`);
  await expectText(page, 'It works once, for one hour');
  const resetMsg = await page.textContent('[role="status"]:has-text("It works once")');
  const resetLink = linkIn(resetMsg, /https?:\/\/\S+\/reset-password\?token=[\w-]+/);
  await shot(page, '106-reset-link');
  const r = await browser.newContext(); const rp = await r.newPage();
  await rp.goto(resetLink);
  await rp.fill('#password', 'SecondPassword2'); await rp.fill('#confirm', 'SecondPassword2'); await rp.click('button:has-text("Save new password")');
  await rp.waitForURL('**/login?reset=1'); await expectText(rp, 'Password changed');
  await rp.fill('#email', mate); await rp.fill('#password', 'SecondPassword2'); await rp.click('button:has-text("Log in")');
  await rp.waitForURL(/dashboard/);
  await r.close();
  const r2 = await browser.newContext(); const rp2 = await r2.newPage();
  await rp2.goto(resetLink); await expectText(rp2, 'work any more'); await r2.close();
  step('reset link set a new password, logged in with it, and the link is used up');

  // ---------------------------------------------------------------- forgot password, email log
  await g.goto(B + '/forgot-password');
  await g.fill('#email', mate); await g.click('button:has-text("Send reset link")');
  await expectText(g, "Email isn't set up on this Paynora server");
  step('forgot-password explains that an owner or admin can make a link');
  await guest.close();

  await page.goto(B + '/settings/email');
  await expectText(page, 'ap@acme.test');
  await page.click('button:has-text("Send a test")'); await expectText(page, "Email isn't set up yet");
  await shot(page, '107-email-log'); step('email settings show the log (invoice, statement, invite)');

  if (errors.length) throw new Error('console errors:\n' + errors.join('\n'));
  await browser.close();
  console.log('\nPart 6 end-to-end: all passed');
})().catch(async (e) => { console.error('✗', e.message); process.exit(1); });
