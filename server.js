const path = require('node:path');
const express = require('express');
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000; // บริการออนไลน์จะกำหนด PORT ให้
const HOST = process.env.PORT ? '0.0.0.0' : '127.0.0.1'; // ขั้นนี้เปิดใช้เฉพาะบนโน้ตบุ๊ก

app.use(express.static(path.join(__dirname, 'public')));

// รายชื่อสถานีพร้อมจำนวนและราคาของอุปกรณ์ที่ว่าง
const stationSql = `
  SELECT s.code, s.name, s.location, s.status,
    COUNT(CASE WHEN e.type = 'umbrella' AND e.status = 'available' THEN 1 END) AS umbrellas,
    COUNT(CASE WHEN e.type = 'raincoat' AND e.status = 'available' THEN 1 END) AS raincoats,
    MAX(CASE WHEN e.type = 'umbrella' THEN e.price END) AS umbrellaPrice,
    MAX(CASE WHEN e.type = 'raincoat' THEN e.price END) AS raincoatPrice
  FROM stations s LEFT JOIN equipment e ON e.station_id = s.id
  GROUP BY s.id ORDER BY s.code`;

app.get('/api/stations', (req, res) => res.json(db.prepare(stationSql).all()));

// ---------- สมาชิก รายการยืม และการจำลอง (DEMO) ----------
const crypto = require('node:crypto');
const sessions = new Map(); // รีสตาร์ตเซิร์ฟเวอร์แล้วต้องเข้าสู่ระบบใหม่
db.exec('CREATE TABLE IF NOT EXISTS return_requests (rental_id INTEGER PRIMARY KEY, station_id INTEGER NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS rental_hours (rental_id INTEGER PRIMARY KEY, hours INTEGER NOT NULL)');
const run = (sql, ...a) => db.prepare(sql).run(...a);
const get = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
const check = (pw, saved) => saved && hash(pw, saved.split(':')[0]) === saved;
run('INSERT OR IGNORE INTO admins (username, password_hash) VALUES (?, ?)', 'admin', hash(process.env.ADMIN_PASSWORD || (process.env.PORT ? crypto.randomUUID() : 'raingo-demo')));
app.use(express.json());

function login(res, data) {
  const token = crypto.randomUUID();
  sessions.set(token, data);
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Strict; Path=/`);
  res.json(data);
}
const token = (req) => /sid=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
const me = (req) => sessions.get(token(req));
const need = (role) => (req, res, next) => me(req)?.role === role ? next() : res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ' });
const fail = (res, error) => res.status(400).json({ error });

app.get('/api/me', (req, res) => res.json(me(req) || null));
app.post('/api/register', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password || password.length < 8) return fail(res, 'กรอกข้อมูลให้ครบ และรหัสผ่านอย่างน้อย 8 ตัว');
  if (get('SELECT 1 FROM users WHERE email = ?', email)) return fail(res, 'อีเมลนี้สมัครแล้ว');
  const id = Number(run('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', name, email, hash(password)).lastInsertRowid);
  login(res, { id, name, email, role: 'user' });
});
app.post('/api/login', (req, res) => {
  const { email = '', password = '' } = req.body;
  const admin = get('SELECT * FROM admins WHERE username = ?', email);
  if (admin && check(password, admin.password_hash)) return login(res, { name: 'ผู้ดูแล', role: 'admin' });
  const u = get('SELECT * FROM users WHERE email = ?', email);
  if (!u || !check(password, u.password_hash)) return fail(res, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  login(res, { id: u.id, name: u.name, email: u.email, role: 'user' });
});
app.post('/api/logout', (req, res) => { sessions.delete(token(req)); res.json({}); });

const rentalSql = `SELECT r.id, r.status, r.type, r.created_at AS created, e.code AS item, e.price, f.name AS fromName, t.name AS toName, x.returned_at AS returned, p.confirmed_at AS paid, u.name AS user, h.hours
  FROM rentals r JOIN users u ON u.id = r.user_id JOIN equipment e ON e.id = r.equipment_id JOIN stations f ON f.id = r.from_station_id
  JOIN payments p ON p.rental_id = r.id LEFT JOIN rental_hours h ON h.rental_id = r.id LEFT JOIN returns x ON x.rental_id = r.id
  LEFT JOIN return_requests q ON q.rental_id = r.id LEFT JOIN stations t ON t.id = COALESCE(x.station_id, q.station_id)`;
app.get('/api/rentals', need('user'), (req, res) => res.json(all(`${rentalSql} WHERE r.user_id = ? ORDER BY r.id DESC`, me(req).id)));
app.post('/api/rentals', need('user'), (req, res) => {
  const { station, type, hours } = req.body;
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) return fail(res, 'เลือกเวลายืม 1 ชั่วโมง ถึง 7 วัน');
  const item = get(`SELECT e.* FROM equipment e JOIN stations s ON s.id = e.station_id WHERE s.code = ? AND s.status = 'open' AND e.type = ? AND e.status = 'available'`, station, type);
  if (!item) return fail(res, 'ไม่มีอุปกรณ์ว่าง');
  if (get(`SELECT 1 FROM rentals WHERE user_id = ? AND type = ? AND status NOT IN ('returned','cancelled')`, me(req).id, type)) return fail(res, 'คุณมีรายการประเภทนี้ค้างอยู่');
  const id = run(`INSERT INTO rentals (user_id, equipment_id, type, from_station_id, status) VALUES (?, ?, ?, ?, 'pending_payment')`, me(req).id, item.id, type, item.station_id).lastInsertRowid;
  run('INSERT INTO rental_hours VALUES (?, ?)', id, hours);
  run('INSERT INTO payments (rental_id, amount) VALUES (?, ?)', id, item.price);
  run(`UPDATE equipment SET status = 'reserved' WHERE id = ?`, item.id);
  res.json({});
});
// เปลี่ยนสถานะได้เฉพาะจากสถานะที่ถูกต้อง
const find = (id, status) => get('SELECT * FROM rentals WHERE id = ? AND status = ?', Number(id), status);
app.post('/api/rentals/:id/cancel', need('user'), (req, res) => {
  const r = find(req.params.id, 'pending_payment');
  if (!r || r.user_id !== me(req).id) return fail(res, 'ยกเลิกไม่ได้');
  run(`UPDATE rentals SET status = 'cancelled' WHERE id = ?`, r.id);
  run(`UPDATE payments SET status = 'cancelled' WHERE rental_id = ?`, r.id);
  run(`UPDATE equipment SET status = 'available' WHERE id = ?`, r.equipment_id);
  res.json({});
});
app.post('/api/rentals/:id/return', need('user'), (req, res) => {
  const r = find(req.params.id, 'active');
  const s = get(`SELECT id FROM stations WHERE code = ? AND status = 'open'`, req.body.station || '');
  if (!r || r.user_id !== me(req).id || !s) return fail(res, 'คืนรายการนี้ไม่ได้');
  run('INSERT INTO return_requests (rental_id, station_id) VALUES (?, ?)', r.id, s.id);
  run(`UPDATE rentals SET status = 'return_pending' WHERE id = ?`, r.id);
  res.json({});
});
// DEMO: ผู้ดูแล หรือเจ้าของรายการ กดจำลองธนาคารและเซนเซอร์ได้
const simulator = (req, res, next) => {
  const u = me(req);
  const owner = u?.role === 'user' && get('SELECT 1 FROM rentals WHERE id = ? AND user_id = ?', Number(req.params.id), u.id);
  return u?.role === 'admin' || owner ? next() : res.status(401).json({ error: 'ไม่มีสิทธิ์ทำรายการนี้' });
};
app.get('/api/admin/rentals', need('admin'), (req, res) => res.json(all(`${rentalSql} ORDER BY r.id DESC`)));
app.post(['/api/admin/:id/pay', '/api/demo/:id/pay'], simulator, (req, res) => {
  const r = find(req.params.id, 'pending_payment');
  if (!r) return fail(res, 'ไม่มีรายการรอชำระ');
  run(`UPDATE payments SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP WHERE rental_id = ?`, r.id);
  run(`UPDATE rentals SET status = 'active' WHERE id = ?`, r.id);
  run(`UPDATE equipment SET status = 'rented', station_id = NULL WHERE id = ?`, r.equipment_id);
  res.json({});
});
app.post(['/api/admin/:id/sensor', '/api/demo/:id/sensor'], simulator, (req, res) => {
  const r = find(req.params.id, 'return_pending');
  if (!r) return fail(res, 'ไม่มีรายการรอคืน');
  const { station_id } = get('SELECT station_id FROM return_requests WHERE rental_id = ?', r.id);
  run('INSERT INTO returns (rental_id, station_id) VALUES (?, ?)', r.id, station_id);
  run(`UPDATE rentals SET status = 'returned' WHERE id = ?`, r.id);
  run(`UPDATE equipment SET status = 'available', station_id = ? WHERE id = ?`, station_id, r.equipment_id);
  res.json({});
});

app.listen(PORT, HOST, () => console.log(`Rain Go (DEMO) เปิดที่ http://localhost:${PORT}`));
