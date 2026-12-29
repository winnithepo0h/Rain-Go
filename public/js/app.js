const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = document.body.dataset.page;
const code = new URLSearchParams(location.search).get('station');
const label = { umbrella: '☂ ร่ม', raincoat: '🧥 เสื้อกันฝน' };
const statusText = { pending_payment: 'รอยืนยันการชำระเงิน', active: 'กำลังยืม', return_pending: 'รอเซนเซอร์ตรวจพบ', returned: 'คืนแล้ว', cancelled: 'ยกเลิก' };
const time = (t) => (t ? new Date(t.replace(' ', 'T') + 'Z').toLocaleString('th-TH') : '-');

async function api(url, body) {
  const res = await fetch('/api/' + url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
const show = (html) => { $('app').innerHTML = html; };
// ผูกปุ่ม: ทำงาน แสดง error ถ้ามี แล้ววาดหน้าใหม่
function on(selector, action) {
  document.querySelectorAll(selector).forEach((el) => el.addEventListener('click', async () => {
    el.disabled = true;
    try {
      const done = await action(el);
      $('message').textContent = typeof done === 'string' ? done : '';
      $('message').className = 'ok';
      await render();
    }
    catch (e) { $('message').className = ''; $('message').textContent = e.message; el.disabled = false; }
  }));
}
const counts = (s) => `<div class="grid">${[['umbrella', s.umbrellas, s.umbrellaPrice], ['raincoat', s.raincoats, s.raincoatPrice]]
  .map(([t, n, p]) => `<div class="card"><h2>${label[t]}</h2><div class="big">${n}</div>พร้อมยืม, ${p} บาท/ครั้ง</div>`).join('')}</div>`;
const head = (s) => `<span class="tag">${s.status === 'open' ? 'เปิดให้บริการ' : 'ปิดปรับปรุง'}</span><h2>${esc(s.name)}</h2><p>${esc(s.code)}, ${esc(s.location)}</p>`;

// ลายสี่เหลี่ยมตกแต่ง ไม่ใช่ QR จริง จึงสแกนจ่ายไม่ได้
const fakeQr = `<svg viewBox="0 0 11 11" width="140" height="140" aria-hidden="true"><rect width="11" height="11" fill="#fff"/><path fill="#123B63" d="${Array.from({ length: 121 }, (_, i) => ((i * 7 + (i >> 2)) % 3 ? '' : `M${i % 11} ${Math.floor(i / 11)}h1v1h-1z`)).join('')}"/></svg>`;

const duration = (h) => (!h ? '-' : h % 24 ? `${h} ชั่วโมง` : `${h / 24} วัน`);
// เวลานับจากตอนชำระเงินสำเร็จ (เวลาในฐานข้อมูลเป็น UTC)
function timer(r) {
  if (!r.hours || !['active', 'return_pending'].includes(r.status)) return '';
  return `<div class="timer" data-due="${Date.parse(r.paid.replace(' ', 'T') + 'Z') + r.hours * 3600000}"></div>`;
}
function tick() {
  document.querySelectorAll('[data-due]').forEach((el) => {
    const left = el.dataset.due - Date.now();
    const sec = Math.floor(Math.abs(left) / 1000);
    const clock = [sec / 3600, (sec / 60) % 60, sec % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');
    el.textContent = `${left < 0 ? 'เกินเวลา' : 'เหลือเวลา'} ${clock}`;
    el.classList.toggle('late', left < 0);
  });
}
setInterval(tick, 1000);

const pages = {
  async home({ stations, station: s, user, mine }) {
    const canReturn = mine.some((r) => r.status === 'active');
    show((s ? `${head(s)}${counts(s)}<a class="btn" href="equipment.html?station=${s.code}">ยืมอุปกรณ์</a><a class="btn alt" href="station.html?station=${s.code}">ดูข้อมูลสถานี</a>
      <button class="btn alt" id="return" ${canReturn ? '' : 'disabled'}>คืนอุปกรณ์</button><p></p>` : '') +
      `<div class="grid">${stations.map((x) => `<a class="card" href="/?station=${x.code}">${head(x)}☂ ${x.umbrellas} &nbsp; 🧥 ${x.raincoats}<br><b>เลือกสถานี →</b></a>`).join('')}</div>`);
    $('return')?.addEventListener('click', () => { location.href = `rentals.html?station=${s.code}`; });
  },
  async station({ station: s }) {
    show(head(s) + counts(s) + `<a class="btn" href="equipment.html?station=${s.code}">ยืมอุปกรณ์</a>`);
  },
  async equipment({ station: s, user }) {
    const ok = user?.role === 'user';
    show(head(s) + counts(s) + `<div class="card"><h2>ระยะเวลายืม</h2><input id="amount" type="number" min="1" value="1"><select id="unit"><option value="1">ชั่วโมง</option><option value="24">วัน (สูงสุด 7)</option></select></div><div class="grid">${['umbrella', 'raincoat'].map((t) => `<button class="btn" data-type="${t}" ${ok && s.status === 'open' && s[t + 's'] ? '' : 'disabled'}>ยืม${label[t]} ${s[t + 'Price']} บาท</button>`).join('')}</div>`
      + (ok ? '' : '<a class="btn alt" href="account.html">เข้าสู่ระบบก่อนยืม</a>'));
    on('[data-type]', async (el) => {
      const hours = Number($('amount').value) * Number($('unit').value);
      if (!confirm(`ยืนยันการยืมจาก ${s.name}\n${el.textContent}\nระยะเวลา ${duration(hours)}`)) return;
      await api('rentals', { station: s.code, type: el.dataset.type, hours });
      location.href = 'rentals.html';
    });
  },
  async account({ user }) {
    if (user) {
      show(`<div class="card"><h2>${esc(user.name)}</h2><p>${esc(user.email)}</p>${user.role === 'admin' ? '<a class="btn" href="admin.html">หน้าผู้ดูแล</a>' : ''}<button class="btn alt" id="out">ออกจากระบบ</button></div>`);
      return on('#out', () => api('logout', {}));
    }
    show(`<div class="grid"><div class="card"><h2>เข้าสู่ระบบ</h2><input id="email" placeholder="อีเมล"><input id="password" type="password" placeholder="รหัสผ่าน"><button class="btn" id="in">เข้าสู่ระบบ</button></div>
      <div class="card"><h2>สมัครสมาชิก</h2><input id="name" placeholder="ชื่อ"><input id="newEmail" type="email" placeholder="อีเมล"><input id="newPassword" type="password" placeholder="รหัสผ่าน 8 ตัวขึ้นไป"><button class="btn alt" id="join">สมัครสมาชิก</button></div></div>`);
    on('#in', () => api('login', { email: $('email').value, password: $('password').value }));
    on('#join', () => api('register', { name: $('name').value, email: $('newEmail').value, password: $('newPassword').value }));
  },
  async rentals({ user, mine, stations }) {
    if (user?.role !== 'user') return show('<a class="btn" href="account.html">เข้าสู่ระบบสมาชิก</a>');
    const options = stations.filter((s) => s.status === 'open').map((s) => `<option value="${s.code}" ${s.code === code ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    show(`<div class="grid">${mine.map((r) => `<div class="card"><span class="tag">${statusText[r.status]}</span><h2>${label[r.type]} ${esc(r.item)}</h2>
      ${timer(r)}<p>${r.price} บาท, ยืม ${duration(r.hours)}<br>ทำรายการ: ${time(r.created)}<br>ชำระ (จำลอง): ${time(r.paid)}<br>จาก: ${esc(r.fromName)}<br>คืนที่: ${esc(r.toName || '-')} ${r.returned ? time(r.returned) : ''}</p>
      ${r.status === 'pending_payment' ? `<button class="qr" data-pay="${r.id}">${fakeQr}<br><b>กดที่ QR เพื่อจำลองการชำระ ${r.price} บาท</b><br>DEMO ไม่มีการโอนเงินจริง</button><button class="btn alt" data-cancel="${r.id}">ยกเลิกรายการ</button>` : ''}
      ${r.status === 'active' ? `<select id="to${r.id}">${options}</select><button class="btn" data-return="${r.id}">คืนที่สถานีนี้</button>` : ''}
      ${r.status === 'return_pending' ? `<button class="btn" data-sensor="${r.id}">จำลอง: ใส่อุปกรณ์เข้าช่องคืนแล้ว</button>` : ''}</div>`).join('') || '<p>ยังไม่มีรายการ</p>'}</div><button class="btn alt" id="refresh">อัปเดตสถานะ</button><a class="btn" href="/">กลับไปหน้าแรก</a>`);
    on('[data-pay]', async (el) => {
      await api(`demo/${el.dataset.pay}/pay`, {});
      return 'ชำระเงินเสร็จสิ้น (จำลอง) ปลดล็อกอุปกรณ์แล้ว (จำลอง)';
    });
    on('[data-sensor]', async (el) => {
      await api(`demo/${el.dataset.sensor}/sensor`, {});
      return 'คืนอุปกรณ์เรียบร้อย (เซนเซอร์จำลอง)';
    });
    on('[data-cancel]', (el) => api(`rentals/${el.dataset.cancel}/cancel`, {}));
    on('[data-return]', (el) => api(`rentals/${el.dataset.return}/return`, { station: $('to' + el.dataset.return).value }));
    on('#refresh', () => {});
  },
  async admin({ user }) {
    if (user?.role !== 'admin') return show('<a class="btn" href="account.html">เข้าสู่ระบบผู้ดูแล</a>');
    const list = await api('admin/rentals');
    const income = list.filter((r) => r.paid).reduce((sum, r) => sum + r.price, 0);
    show(`<p>รายการทั้งหมด ${list.length}, ยอดชำระจำลอง ${income} บาท</p><div class="grid">${list.map((r) => `<div class="card"><span class="tag">${statusText[r.status]}</span><h2>${esc(r.user)}: ${esc(r.item)}</h2><p>${r.price} บาท, จาก ${esc(r.fromName)}</p>
      ${r.status === 'pending_payment' ? `<button class="btn" data-act="${r.id}/pay">จำลอง: ยืนยันรับเงิน</button>` : ''}${r.status === 'return_pending' ? `<button class="btn" data-act="${r.id}/sensor">จำลอง: เซนเซอร์พบของที่ ${esc(r.toName)}</button>` : ''}</div>`).join('')}</div><button class="btn alt" id="refresh">อัปเดต</button>`);
    on('[data-act]', (el) => api('admin/' + el.dataset.act, {}));
    on('#refresh', () => {});
  },
};

async function render() {
  const [stations, user] = await Promise.all([api('stations'), api('me')]);
  const mine = user?.role === 'user' ? await api('rentals') : [];
  const station = stations.find((s) => s.code === code);
  if (!station && (page === 'station' || page === 'equipment')) return show('<a class="btn" href="/">เลือกสถานี</a>');
  await pages[page]({ stations, user, mine, station });
  tick();
}

$('back').hidden = page === 'home' && !code;
$('back').addEventListener('click', () => (document.referrer.startsWith(location.origin) && history.length > 1 ? history.back() : (location.href = '/')));
window.addEventListener('pageshow', (e) => e.persisted && location.reload());
render().catch(() => { $('message').textContent = 'โหลดข้อมูลไม่สำเร็จ ตรวจสอบว่าเซิร์ฟเวอร์ยังทำงานอยู่'; });
