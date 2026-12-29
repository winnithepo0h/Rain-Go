// ข้อมูลตัวอย่างสำหรับ DEMO (ไม่ใช่ข้อมูลจริง)
const stations = [
  ['RAIN-A001', 'อาคารเฉลิมพระเกียรติ (อาคาร 1)', 'ชั้น 1 ทางเข้าหลัก (จุดตั้งตัวอย่าง)'],
  ['RAIN-A002', 'อาคารเกษมนครา (อาคาร 2)', 'หน้าประตูทางเข้า (จุดตั้งตัวอย่าง)'],
  ['RAIN-A003', 'โรงอาหาร', 'ข้างทางเข้า (จุดตั้งตัวอย่าง)'],
  ['RAIN-A004', 'หอพักนักศึกษา', 'โถงชั้นล่าง (จุดตั้งตัวอย่าง)'],
];
const items = [ // ประเภท, รหัสนำหน้า, ราคา (บาท), จำนวนต่อสถานี
  ['umbrella', 'UMB', 10, 4],
  ['raincoat', 'RCT', 15, 3],
];

module.exports = function seed(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM stations').get().n > 0) return;
  const addStation = db.prepare('INSERT INTO stations (code, name, location) VALUES (?, ?, ?)');
  const addItem = db.prepare('INSERT INTO equipment (code, type, price, station_id) VALUES (?, ?, ?, ?)');
  stations.forEach((station, s) => {
    const id = addStation.run(...station).lastInsertRowid;
    for (const [type, prefix, price, count] of items) {
      for (let i = 1; i <= count; i++) addItem.run(`${prefix}-${s + 1}${String(i).padStart(2, '0')}`, type, price, id);
    }
  });
};
