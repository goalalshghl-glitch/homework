// بوت مدرستي: يدخل بحسابك، يقرأ الواجبات والاختبارات الحالية، يضيف الجديد للدفتر ويرسل لك إشعار.
// ما يطبع أي بيانات شخصية في السجل لأن المستودع عام.
import { chromium } from 'playwright';
import { need, rpc, notifyAll } from './lib.mjs';
import { readCards, toItems, daysLeftText } from './parse.mjs';

const EMAIL = need('MADRASATI_EMAIL');
const PASSWORD = need('MADRASATI_PASSWORD');
const TOKEN = need('BOT_TOKEN');
const BASE = 'https://schools.madrasati.sa';

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const host = page => { try { return new URL(page.url()).host; } catch { return '?'; } };

async function visible(loc) { try { return await loc.first().isVisible(); } catch { return false; } }

async function login(page) {
  // لو الجلسة محفوظة من قبل (على الكمبيوتر)، يدخل على طول
  await page.goto(`${BASE}/Student/Home/Index`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(1500);
  if (/\/Student\//i.test(page.url()) && !/login/i.test(page.url())) { log('الجلسة محفوظة، دخل على طول'); return; }
  log('فتح صفحة الدخول');
  await page.goto(`${BASE}/login?Language=1`, { waitUntil: 'domcontentloaded' });
  await page.getByText('الدخول بحساب مايكروسوفت', { exact: false }).first().click();

  const deadline = Date.now() + 120_000;
  let emailDone = false, passDone = false;
  while (Date.now() < deadline) {
    await page.waitForTimeout(1500);
    const url = page.url();
    if (url.startsWith(BASE) && /\/(Student|SystemUser|Home)\//i.test(url)) { log('تم الدخول'); return; }

    // رسالة خطأ من مايكروسوفت
    const err = page.locator('#usernameError, #passwordError, #errorText, .alert-error, #error');
    if (await visible(err)) {
      const t = (await err.first().innerText()).replace(/\s+/g, ' ').slice(0, 160);
      throw new Error('مايكروسوفت رفضت الدخول: ' + t);
    }
    // طلب تحقق إضافي
    if (await visible(page.locator('#idDiv_SAOTCS_Proofs, #idDiv_SAOTCC_Title, input[name="otc"], #idTxtBx_SAOTCC_OTC'))) {
      throw new Error('مايكروسوفت تطلب تحقق إضافي (رمز أو موافقة من الجوال)، والبوت ما يقدر يكمّل.');
    }
    if (await visible(page.getByText(/More information required|مطلوب مزيد من المعلومات/))) {
      throw new Error('مايكروسوفت تطلب معلومات أمان إضافية للحساب. سجّل دخول مرة بنفسك وكمّلها.');
    }

    // اختيار حساب
    const tile = page.locator('#tilesHolder [data-test-id], .table[role="button"]');
    if (!emailDone && await visible(tile) && !(await visible(page.locator('input[type="password"]')))) {
      await tile.first().click().catch(() => {}); emailDone = true; continue;
    }
    // الإيميل
    const user = page.locator('input[name="loginfmt"]:visible, input[type="email"]:visible, input[name="UserName"]:visible, input#userNameInput:visible');
    const pass = page.locator('input[type="password"]:visible');
    if (await visible(user) && !(await user.first().inputValue())) {
      await user.first().fill(EMAIL);
      if (!(await visible(pass))) { await page.keyboard.press('Enter'); emailDone = true; continue; }
    }
    // كلمة المرور
    if (await visible(pass) && !passDone) {
      await pass.first().fill(PASSWORD);
      await page.keyboard.press('Enter');
      passDone = true; log('أُرسلت بيانات الدخول'); continue;
    }
    // "تبقى مسجّل دخول؟"
    const kmsi = page.locator('#KmsiCheckboxField, #KmsiDescription');
    if (await visible(kmsi)) { await page.locator('#idSIButton9, input[type="submit"]').first().click().catch(() => {}); continue; }
    // أي زر متابعة في صفحة مايكروسوفت
    if (/microsoftonline|live\.com|adfs/i.test(host(page)) && passDone) {
      const next = page.locator('#idSIButton9:visible');
      if (await visible(next)) await next.first().click().catch(() => {});
    }
    // صفحة اختيار الدور في مدرستي
    if (url.startsWith(BASE)) {
      const student = page.getByRole('link', { name: /طالب/ });
      if (await visible(student)) await student.first().click().catch(() => {});
    }
  }
  throw new Error('انتهى الوقت وما تم الدخول (آخر صفحة: ' + host(page) + ')');
}

async function findLink(page, re) {
  const hrefs = await page.$$eval('a[href]', as => as.map(a => a.getAttribute('href')));
  const h = hrefs.find(x => re.test(x || ''));
  return h ? new URL(h, BASE).href : null;
}

function current(url) {
  const u = new URL(url);
  u.searchParams.set('searchByStatus', 'Current');
  return u.href;
}

async function readAllPages(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const cards = await page.evaluate(readCards);
  // صفحات إضافية لو فيه أكثر من صفحة
  const more = await page.$$eval('.pagination a[href], a.page-link[href]', as =>
    [...new Set(as.map(a => a.href).filter(h => h && !h.endsWith('#') && !/javascript:/i.test(h)))]);
  for (const h of more.slice(0, 8)) {
    if (h === page.url()) continue;
    await page.goto(h, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(1000);
    for (const c of await page.evaluate(readCards)) if (!cards.some(x => x.mid === c.mid)) cards.push(c);
  }
  return cards;
}

// على الكمبيوتر نحفظ جلسة الدخول في مجلد عشان ما يسجّل دخول كل مرة
const PROFILE = process.env.BOT_PROFILE_DIR;
const opts = { locale: 'ar-SA', timezoneId: 'Asia/Riyadh', headless: true };
// على ويندوز نستخدم متصفح Edge الموجود في الجهاز بدل ما ننزّل متصفح
if (process.env.BOT_BROWSER_CHANNEL) opts.channel = process.env.BOT_BROWSER_CHANNEL;
const ctxB = PROFILE ? await chromium.launchPersistentContext(PROFILE, opts)
  : await (await chromium.launch({ headless: true, channel: opts.channel })).newContext({ locale: opts.locale, timezoneId: opts.timezoneId });
const browser = { close: () => ctxB.close() };
const page = ctxB.pages()[0] || await ctxB.newPage();
page.setDefaultTimeout(30_000);

let ctx;
try {
  ctx = await rpc('bot_context', { p_token: TOKEN });
  await login(page);

  if (!/\/Student\//.test(page.url())) await page.goto(`${BASE}/Student/Home/Index`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  let hwUrl = await findLink(page, /\/Student\/Home\/Assignments\?/i);
  await page.goto(`${BASE}/Student/Home/ExamType`, { waitUntil: 'domcontentloaded' });
  const exUrl = await findLink(page, /\/Student\/Home\/Exams\?/i);
  hwUrl = hwUrl || await findLink(page, /\/Student\/Home\/Assignments\?/i);
  // لو ما لقينا رابط الواجبات، نبنيه بنفس معرّفات رابط الاختبارات
  if (!hwUrl && exUrl) {
    const q = new URL(exUrl).searchParams, u = new URL(`${BASE}/Student/Home/Assignments`);
    for (const [k, v] of q) { const key = k.toLowerCase(); if (key === 'subjectid') u.searchParams.set('SubjectId', v); if (key === 'schoolid') u.searchParams.set('SchoolId', v); if (key === 'uid') u.searchParams.set('UId', v); }
    hwUrl = u.href;
  }
  log(`روابط: الواجبات ${hwUrl ? '✓' : '✗'} الاختبارات ${exUrl ? '✓' : '✗'}`);
  if (!hwUrl && !exUrl) throw new Error('ما لقيت صفحة الواجبات أو الاختبارات بعد الدخول.');

  const hwCards = hwUrl ? await readAllPages(page, current(hwUrl)) : [];
  const exCards = exUrl ? await readAllPages(page, current(exUrl)) : [];
  log(`لقيت ${hwCards.length} واجب و ${exCards.length} اختبار حالي`);

  const subjects = Array.isArray(ctx.subjects) && ctx.subjects.length ? ctx.subjects.map(s => ({ ...s })) : [];
  const hw = toItems(hwCards, 'hw', subjects);
  const ex = toItems(exCards, 'ex', subjects);
  const items = [...hw.items, ...ex.items];
  const changed = hw.subjectsChanged || ex.subjectsChanged;

  const added = await rpc('bot_add', { p_token: TOKEN, p_items: items, p_subjects: changed ? subjects : null });
  log(`انضاف ${added.length} عنصر جديد للدفتر`);

  if (added.length) {
    const nameOf = id => (subjects.find(s => s.id === id) || {}).name || '';
    const line = a => {
      const d = a.data, isEx = a.col === 'exams';
      return `${isEx ? '📝 اختبار' : '📘 واجب'} ${nameOf(d.subject)}: ${d.title} · ${daysLeftText(isEx ? d.date : d.due) || 'بدون موعد'}`;
    };
    const nHw = added.filter(a => a.col === 'homework').length, nEx = added.length - nHw;
    const title = added.length === 1
      ? (nEx ? `اختبار جديد في ${nameOf(added[0].data.subject)}` : `واجب جديد في ${nameOf(added[0].data.subject)}`)
      : [nHw ? `${nHw} واجب` : '', nEx ? `${nEx} اختبار` : ''].filter(Boolean).join(' و ') + ' جديد';
    await notifyAll(TOKEN, ctx, {
      title, body: added.slice(0, 4).map(line).join('\n') + (added.length > 4 ? `\nو${added.length - 4} غيرها…` : ''),
      url: nEx && !nHw ? 'index.html#exams' : 'index.html#homework', tag: 'madrasati-' + Date.now()
    });
  }
} catch (e) {
  console.error('فشل:', e.message);
  if (ctx) await notifyAll(TOKEN, ctx, { title: 'بوت مدرستي ما اشتغل ⚠️', body: e.message.slice(0, 180), url: 'index.html', tag: 'bot-error' }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
