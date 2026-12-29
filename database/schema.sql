PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stations (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, location TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','maintenance')));
CREATE TABLE IF NOT EXISTS equipment (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, type TEXT NOT NULL CHECK (type IN ('umbrella','raincoat')), price INTEGER NOT NULL, station_id INTEGER REFERENCES stations(id), status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','reserved','rented','damaged','lost')));
CREATE TABLE IF NOT EXISTS rentals (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), equipment_id INTEGER NOT NULL REFERENCES equipment(id), type TEXT NOT NULL, from_station_id INTEGER NOT NULL REFERENCES stations(id), status TEXT NOT NULL CHECK (status IN ('pending_payment','active','return_pending','returned','cancelled')), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
-- กันยืมซ้ำ: อุปกรณ์ 1 ชิ้น และสมาชิก 1 คนต่อประเภท มีรายการที่ยังไม่ปิดได้รายการเดียว
CREATE UNIQUE INDEX IF NOT EXISTS one_open_per_item ON rentals(equipment_id) WHERE status NOT IN ('returned','cancelled');
CREATE UNIQUE INDEX IF NOT EXISTS one_open_per_user_type ON rentals(user_id, type) WHERE status NOT IN ('returned','cancelled');
CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY, rental_id INTEGER NOT NULL UNIQUE REFERENCES rentals(id), amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')), confirmed_at TEXT);
CREATE TABLE IF NOT EXISTS returns (id INTEGER PRIMARY KEY, rental_id INTEGER NOT NULL UNIQUE REFERENCES rentals(id), station_id INTEGER NOT NULL REFERENCES stations(id), returned_at TEXT DEFAULT CURRENT_TIMESTAMP);
