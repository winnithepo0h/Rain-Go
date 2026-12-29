// เปิดฐานข้อมูล สร้างตาราง และใส่ข้อมูลตัวอย่างในครั้งแรก
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const seed = require('./seed');

const db = new DatabaseSync(path.join(__dirname, 'raingo-demo.db'));
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
seed(db);

module.exports = db;
