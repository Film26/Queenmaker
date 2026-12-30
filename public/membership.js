// public/membership.js
// หน้า MEMBERSHIP (เมนูด้านซ้าย เปิดเป็นแท็บใหม่) - จัดระดับสมาชิกตาม "เกณฑ์ Customer Tier" จาก "ยอดซื้อ 12 เดือนย้อนหลัง (Rolling)"
// ของลูกค้าแต่ละคนในข้อมูลหลักที่นำเข้า (rawData) ไม่มีฐานข้อมูลสมาชิกแยก: ทุกตัวเลขคำนวณจากออเดอร์จริงทุกครั้งที่เปิดหน้า/ข้อมูล
// อัปเดต (ข้อมูลของ Sales Admin ถูกกรองมาจากเซิร์ฟเวอร์แล้ว จึงเห็นเฉพาะลูกค้าของตัวเองเหมือนหน้าอื่น)
// - เกณฑ์มี 2 ชุด: Holista และ Kides Group (ลูกค้าที่ออเดอร์ส่วนใหญ่มาจากช่องทาง FBK / LK) แก้ตัวเลขได้ที่ MEMBERSHIP_GROUPS
// - ตัวกรอง Rolling / YTD เลือก "ช่วงที่ดูยอดซื้อ" (นับเฉพาะลูกค้าที่มียอดในช่วงนั้น) ส่วน Tier ยึด Rolling 12 เดือนเสมอ
//   นับถอยหลังจากวันสุดท้ายของช่วง: วันที่ล่าสุดในข้อมูล หรือ 31 ธ.ค. เมื่อดูปีที่ผ่านมา (= ยอดทั้งปีนั้นพอดี)
// - Segment 1/2 (เกณฑ์แก้ได้ใน Settings > แบ่งกลุ่มลูกค้า) นับจาก "วันที่ล่าสุดในข้อมูล" ไม่ใช่วันนี้
//   ตัวเลขจึงไม่เปลี่ยนเองถ้าข้อมูลไม่ได้อัปเดต - Segment 2 ดูทีละสินค้า (รอบเติมของแต่ละสินค้าแก้ได้ในหน้าเดียวกัน)
//   ลูกค้าที่มีสินค้าตัวไหนถึงรอบเติม (REFILL) = Segment 2 เป็น REFILL และแสดงในคอลัมน์ "สินค้าใกล้หมด"
// - เรียงเริ่มต้น "ลำดับความสำคัญ": REFILL ก่อน แล้วไล่ระดับ (Platinum ใกล้ Diamond ก่อน) ตามยอดที่ขาดถึงระดับถัดไปน้อยไปมาก
//   Diamond (ไม่มีระดับถัดไป) อยู่ท้าย
// - ผู้ดูแล (Assign): Role ที่มีสิทธิ์ assign ย้ายลูกค้าไปให้แอดมินอีกคนดูแลได้ (ทีละคนหรือหลายคน) - ย้ายจริง: แอดมินใหม่เห็นลูกค้า
//   และประวัติทั้งหมด แอดมินเดิมไม่เห็นแล้ว (กรองที่เซิร์ฟเวอร์ lib/assignStore.js)
// - Note/สถานะที่บันทึก เข้าชีต Google "Membership" ด้วย (lib/membershipSheet.js)

// เรียงจากระดับสูงสุดลงมา (สีตามเกณฑ์ Customer Tier): color = สีแท่ง/กรอบ, fg = สีตัวอักษร, soft/band = พื้นอ่อน
const MEMBERSHIP_TIERS = [
  { id: 'diamond', name: 'Diamond', th: 'ลูกค้าคนสำคัญที่สุดของแบรนด์', color: '#7c3aed', fg: '#6d28d9', onBar: '#ffffff', soft: '#ede9fe', band: '#f5f3ff', icon: 'fa-gem' },
  { id: 'platinum', name: 'Platinum', th: 'ลูกค้าประจำยอดสูงมาก', color: '#4aa3df', fg: '#0369a1', onBar: '#ffffff', soft: '#e0f2fe', band: '#f0f9ff', icon: 'fa-crown' },
  { id: 'gold', name: 'Gold', th: 'ลูกค้าประจำที่ซื้อยอดสูง', color: '#d4a03a', fg: '#a16207', onBar: '#ffffff', soft: '#fdf3dc', band: '#fffaf0', icon: 'fa-medal' },
  { id: 'silver', name: 'Silver', th: 'ลูกค้าที่กลับมาซื้อต่อเนื่อง', color: '#b8c0c9', fg: '#5f6b77', onBar: '#1f2937', soft: '#edf0f3', band: '#f6f7f9', icon: 'fa-award' },
  { id: 'junior', name: 'Junior', th: 'สมาชิกใหม่และลูกค้าทั่วไป', color: '#22c55e', fg: '#15803d', onBar: '#ffffff', soft: '#dcfce7', band: '#f0fdf4', icon: 'fa-seedling' }
];
// ยอดซื้อขั้นต่ำ (บาท) ใน 12 เดือนของแต่ละระดับ แยกตามกลุ่มเกณฑ์
const MEMBERSHIP_GROUPS = [
  { id: 'main', name: 'Holista', mins: { diamond: 45000, platinum: 35000, gold: 25000, silver: 5900, junior: 0 } },
  { id: 'kides', name: 'Kides', mins: { diamond: 25000, platinum: 18000, gold: 12000, silver: 3000, junior: 0 } }
];
// ลูกค้าที่ออเดอร์มาจาก Sub Channel เหล่านี้เกินครึ่ง = ใช้เกณฑ์ Kides
const MEMBERSHIP_KIDES_SUBCHANNELS = ['FBK', 'LK'];
// สีของ Segment 1/2 (ชื่อกลุ่มมาจาก getCustomerSegments ใน insighthub.js)
const MEMBERSHIP_SEGMENTS = {
  NEW: { color: '#1d4ed8', bg: '#dbeafe' },
  ACTIVE: { color: '#15803d', bg: '#dcfce7' },
  REFILL: { color: '#6d28d9', bg: '#ede9fe' },
  RISK: { color: '#b45309', bg: '#fef3c7' },
  CHURN: { color: '#b91c1c', bg: '#fee2e2' }
};
const MEMBERSHIP_PAGE_SIZE = 20;
// ลูกค้าที่ยอด 12 เดือนถึง 80% ของเกณฑ์ระดับถัดไปแล้ว = "ใกล้เลื่อนระดับ"
const MEMBERSHIP_NEAR_UPGRADE = 0.8;

// customer = id ของลูกค้าที่เปิดดูรายละเอียดอยู่ (null = หน้ารายชื่อ), historyAll = แสดงประวัติออเดอร์ครบทุกรายการ
// notes = Note ของแต่ละ Member จาก /api/notes (null = ยังไม่โหลด) - คีย์คือ id ของ Member (getCustomerUniqueId)
// period = ช่วงที่ดู ('rolling' | 'ytd'), year = ปีที่ดูเมื่อเลือก ytd, seg1/seg2 = ตัวกรอง Segment ของตาราง
// statusOptions = ตัวเลือกคอลัมน์สถานะ (/api/notes/status-options), assignments = ผู้ดูแลที่ถูกย้าย (/api/notes?resource=assign)
// owner = ตัวกรองผู้ดูแล, selected = ลูกค้าที่ติ๊กไว้สำหรับมอบหมายทีละหลายคน
const memState = { search: '', tier: 'all', group: 'all', period: 'rolling', year: null, seg1: 'all', seg2: 'all', owner: 'all', sort: 'priority', page: 1, customer: null, historyAll: false, listScroll: 0, notes: null, statusOptions: null, assignments: null, selected: new Set() };
let memCache = { src: null, base: null, key: null, data: null };

function memEsc(v) {
  return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const memMoney = (v) => '฿' + Math.round(v || 0).toLocaleString('th-TH');
const memCompact = (v) => (typeof formatCompactCurrency === 'function' ? formatCompactCurrency(v, 1) : memMoney(v));
const memGroupById = (id) => MEMBERSHIP_GROUPS.find(g => g.id === id) || MEMBERSHIP_GROUPS[0];
const memTierOf = (spend, group) => MEMBERSHIP_TIERS.find(t => spend >= group.mins[t.id]) || MEMBERSHIP_TIERS[MEMBERSHIP_TIERS.length - 1];
const memToTime = (d) => d ? Date.UTC(d.y, d.m - 1, d.d) : null;
const memSegPill = (seg) => `<span class="mem-status" style="color:${MEMBERSHIP_SEGMENTS[seg].color}; background:${MEMBERSHIP_SEGMENTS[seg].bg};">${seg}</span>`;
// ช่วง 12 เดือนที่จบวันที่ end (รวมวันนั้น) เช่น 14 ธ.ค. 2025 - 13 ธ.ค. 2026
function memRollingWindow(end) {
  const t = new Date(Date.UTC(end.y - 1, end.m - 1, end.m === 2 && end.d === 29 ? 28 : end.d) + 86400000);
  return { from: { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }, to: end };
}
// ยอดซื้อและจำนวนออเดอร์ (ไม่นับเลขออเดอร์ซ้ำ) ของลูกค้าในช่วงวันที่
function memSumWindow(c, win) {
  const num = (d) => d.y * 10000 + d.m * 100 + d.d;
  const from = num(win.from), to = num(win.to), seen = new Set();
  let spend = 0, orders = 0;
  c.tx.forEach(t => {
    if (t.val < from || t.val > to) return;
    spend += t.amount;
    if (t.oid) { if (seen.has(t.oid)) return; seen.add(t.oid); }
    orders++;
  });
  return { spend, orders };
}
// ชื่อสินค้าเทียบกับตารางรอบเติม (ตัวพิมพ์ใหญ่ เว้นวรรคเดียว) และกลุ่มสินค้า = ข้อความก่อน "=" เช่น "PLUS = 10" -> "PLUS"
const memProductKey = (s) => String(s || '').trim().toUpperCase().replace(/\s+/g, ' ');
const memProductFamily = (key) => key.split('=')[0].trim() || key;
const memDaysBetween = (a, b) => (a && b ? Math.round((memToTime(b) - memToTime(a)) / 86400000) : Infinity);
// Segment 2 ทีละกลุ่มสินค้า: วันนับจากครั้งล่าสุดที่ซื้อสินค้ากลุ่มนั้น เทียบรอบเติมของชุดที่ซื้อครั้งนั้น (getProductDays x Buffer)
function memProductSegments(c, latest) {
  const buffer = window.getSegmentRules().refillBuffer;
  return Object.keys(c.families || {}).map(fam => {
    const f = c.families[fam];
    const days = memDaysBetween(f.last, latest);
    const rw = Math.round((getProductDays(f.key) || 0) * buffer); // 0 = ไม่มีรอบเติม (ของแถม/ยังไม่ตั้ง) -> ไม่คิด
    return { family: fam, key: f.key, days, rw, seg: getCustomerSegments(days, rw).segment2, order: f.last.val };
  }).filter(p => p.rw > 0).sort((a, b) => a.days - b.days);
}
function memSegmentsOf(c, latest) {
  const days = memDaysBetween(c.last, latest);
  // ออเดอร์ล่าสุดก่อน 01/01/2026 = SKU แบบเก่า ไม่นำสินค้ามาคิดรอบเติม
  const newSku = c.last && c.last.val >= (window.QM_REFILL_SKU_SINCE || 20260101);
  const seg = getCustomerSegments(days, getRefillWindow(newSku ? c.lastProduct : ''));
  const products = memProductSegments(c, latest);
  // สินค้าใกล้หมด: ออเดอร์ที่มีสินค้าถึงรอบเติม (REFILL) -> แสดงทุกสินค้าในออเดอร์นั้น (เช่น PLUS = 6|GOLD = 3 ขึ้นทั้ง 2 ตัว)
  // ยกเว้นตัวที่ซื้อใหม่แล้วในออเดอร์หลังจากนั้น - แต่ละตัวมีจำนวนวันที่เหลือก่อนหมดของตัวเอง (rw - วันที่ผ่านมา)
  // เรียงจากใกล้หมดที่สุด
  const dueOrders = new Set(products.filter(p => p.seg === 'REFILL').map(p => p.order));
  const refill = products.filter(p => dueOrders.has(p.order)).map(p => ({ p, left: p.rw - p.days }))
    .sort((a, b) => a.left - b.left)
    .map(({ p, left }) => p.key + ' (' + (left > 0 ? 'อีก ' + left + ' วัน' : left === 0 ? 'หมดวันนี้' : 'เลยมา ' + (-left) + ' วัน') + ')');
  // สินค้าตัวไหนถึงรอบเติม = REFILL แม้ออเดอร์ล่าสุดจะเป็นสินค้าอื่น
  const segment2 = refill.length ? 'REFILL' : seg.segment2;
  return { days, segment1: seg.segment1, segment2, refill, products };
}
function memMaskPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length < 7) return d ? d : '-';
  return d.slice(0, 3) + '-xxx-' + d.slice(-4);
}
function memDateText(d) {
  if (!d) return '-';
  const th = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return d.d + ' ' + th[d.m - 1] + ' ' + d.y;
}

// รวมออเดอร์เป็นรายลูกค้า (คำนวณครั้งเดียวต่อชุดข้อมูล): ยอดซื้อและจำนวนออเดอร์แยกรายปี (ไม่นับเลขออเดอร์ซ้ำ),
// ซื้อครั้งแรก/ล่าสุด, ช่องทางที่ซื้อบ่อยสุด และจำนวนออเดอร์จาก FBK/LK (ใช้ตัดสินกลุ่มเกณฑ์)
function memBuildBase(rows) {
  const hasOrderCol = typeof getOrderIdColumnKey === 'function' && !!getOrderIdColumnKey();
  const kidesSubs = MEMBERSHIP_KIDES_SUBCHANNELS.map(s => s.toUpperCase());
  const byId = new Map(), years = new Set();
  let latestVal = 0, latest = null;
  rows.forEach(row => {
    if (typeof isSaleOrder === 'function' && !isSaleOrder(row)) return;
    const id = getCustomerUniqueId(row);
    if (!id) return;
    let c = byId.get(id);
    if (!c) {
      c = { id, name: '', phone: '', spendByYear: {}, ordersByYear: {}, orderKeys: new Set(), tx: [], first: null, last: null, lastChannel: '', lastProduct: '', lastAdmin: '', families: {}, channels: {}, rowCount: 0, kidesRows: 0, rows: [] };
      byId.set(id, c);
    }
    if (!c.name) c.name = String(getRowValue(row, ['CustomerName', 'Customer Name', 'ชื่อ (ลูกค้า)', 'ชื่อลูกค้า', 'ชื่อ']) || '').trim();
    if (!c.phone) c.phone = String(getRowValue(row, ['Phone', 'phone', 'เบอร์โทร (ลูกค้า)', 'เบอร์โทร', 'เบอร์']) || '').trim();
    c.rowCount++;
    c.rows.push(row); // ใช้ตอนเปิดดูรายละเอียดลูกค้า (memCustomerDetail)
    const sub = typeof getNormalizedSubChannel === 'function' ? String(getNormalizedSubChannel(row) || '').trim().toUpperCase() : '';
    if (kidesSubs.indexOf(sub) !== -1) c.kidesRows++;
    const ch = typeof getNormalizedChannel === 'function' ? getNormalizedChannel(getRowValue(row, ['ช่องทาง', 'Channel']), row) : '';
    if (ch) c.channels[ch] = (c.channels[ch] || 0) + 1;
    const d = parseDate(window.getRowDateStr(row));
    if (!d) return; // ไม่มีวันที่ = ไม่รู้ว่าเป็นยอดของปีไหน
    years.add(d.y);
    const val = d.y * 10000 + d.m * 100 + d.d;
    const dd = { y: d.y, m: d.m, d: d.d, val };
    if (!c.first || val < c.first.val) c.first = dd;
    const prodStr = String(getRowValue(row, ['Product Set', 'ชื่อสินค้า', 'Product', 'รายการขาย']) || '');
    // ครั้งล่าสุดที่ซื้อแต่ละกลุ่มสินค้า และชุดที่ซื้อครั้งนั้น (Segment 2 ทีละสินค้า ดู memProductSegments)
    // เฉพาะออเดอร์ตั้งแต่ 01/01/2026 (SKU แบบใหม่ - insighthub.js REFILL_SKU_SINCE) ยอด/ออเดอร์ยังนับทุกแถว
    if (val >= (window.QM_REFILL_SKU_SINCE || 20260101)) prodStr.split('|').map(memProductKey).filter(k => k && !(window.qmIsGiftProduct && window.qmIsGiftProduct(k))).forEach(key => {
      const fam = memProductFamily(key);
      const f = c.families[fam];
      if (!f || val >= f.last.val) c.families[fam] = { last: dd, key };
    });
    if (!c.last || val >= c.last.val) {
      c.last = dd;
      c.lastProduct = prodStr; // หารอบเติมสินค้า (Segment 2) เหมือน InsightHub
      c.lastAdmin = typeof getNormalizedAdmin === 'function' ? String(getNormalizedAdmin(row) || '').trim() : '';
      // ช่องทางของออเดอร์ล่าสุด เช่น "Facebook · FBK" (Sub Channel ต่อท้ายเมื่อไม่ซ้ำกับช่องทางหลัก)
      const subRaw = sub && sub !== 'UNKNOWN' && sub !== String(ch).toUpperCase() ? String(getNormalizedSubChannel(row)).trim() : '';
      c.lastChannel = [ch, subRaw].filter(Boolean).join(' · ');
    }
    if (val > latestVal) { latestVal = val; latest = dd; }
    const amount = getRowRevenueOrZero(row);
    const oid = hasOrderCol ? getOrderId(row) : '';
    c.tx.push({ val, amount, oid });
    c.spendByYear[d.y] = (c.spendByYear[d.y] || 0) + amount;
    let newOrder = true;
    if (oid) { const k = d.y + '|' + oid; newOrder = !c.orderKeys.has(k); c.orderKeys.add(k); }
    if (newOrder) c.ordersByYear[d.y] = (c.ordersByYear[d.y] || 0) + 1;
  });
  const customers = Array.from(byId.values()).map(c => ({
    id: c.id, name: c.name || '(ไม่มีชื่อ)', phone: c.phone, spendByYear: c.spendByYear, ordersByYear: c.ordersByYear,
    tx: c.tx, first: c.first, last: c.last, rows: c.rows, lastChannel: c.lastChannel || '-', lastProduct: c.lastProduct,
    lastAdmin: c.lastAdmin && c.lastAdmin !== 'Unknown' ? c.lastAdmin : '', families: c.families,
    group: memGroupById(c.kidesRows * 2 > c.rowCount ? 'kides' : 'main'),
    topChannel: Object.keys(c.channels).sort((a, b) => c.channels[b] - c.channels[a])[0] || '-'
  }));
  const custById = new Map(customers.map(c => [c.id, c]));
  return { customers, byId: custById, years: Array.from(years).sort((a, b) => b - a), latest };
}

// สมาชิกของช่วงที่เลือก (ทุกกลุ่ม) - ตัวกรองกลุ่ม/ระดับ/ค้นหา ทำทีหลังใน memView / memFilteredMembers
function buildMembershipData() {
  const rows = window.rawData || (typeof rawData !== 'undefined' ? rawData : []);
  if (memCache.src !== rows) memCache = { src: rows, base: memBuildBase(rows), key: null, data: null };
  const base = memCache.base;
  if (memState.year === null || base.years.indexOf(memState.year) === -1) memState.year = base.years[0] || null;
  const year = memState.year;
  const rules = window.getSegmentRules();
  const refillCfg = typeof window.getRefillDaysConfig === 'function' ? window.getRefillDaysConfig() : null;
  const key = [memState.period, year, JSON.stringify(rules), refillCfg ? refillCfg.version : ''].join('|');
  if (memCache.key === key && memCache.data) return memCache.data;

  const now = new Date();
  const latest = base.latest || { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() }; // ไม่มีแถวที่อ่านวันที่ได้ = ไม่มีสมาชิก
  const rolling = memState.period === 'rolling';
  const pastYear = !rolling && year !== null && year !== latest.y;
  const end = pastYear ? { y: year, m: 12, d: 31 } : latest;
  const tierWin = memRollingWindow(end); // Tier ยึด Rolling 12 เดือนเสมอ ไม่ว่าจะดูช่วงไหน
  const win = rolling ? tierWin : { from: { y: end.y, m: 1, d: 1 }, to: end };
  const label = rolling ? '12 เดือนล่าสุด' : pastYear ? 'ปี ' + year : 'YTD ' + end.y;
  const rangeOf = (w) => memDateText(w.from) + ' - ' + memDateText(w.to);
  const members = base.customers.map(c => ({ c, sum: memSumWindow(c, win) })).filter(x => x.sum.spend > 0).map(({ c, sum }) => {
    const { spend, orders } = sum;
    const tierSpend = rolling ? spend : memSumWindow(c, tierWin).spend;
    const tier = memTierOf(tierSpend, c.group);
    const tierIdx = MEMBERSHIP_TIERS.indexOf(tier);
    const next = tierIdx > 0 ? MEMBERSHIP_TIERS[tierIdx - 1] : null;
    const nextMin = next ? c.group.mins[next.id] : 0;
    const seg = memSegmentsOf(c, latest);
    return {
      id: c.id, name: c.name, phone: c.phone, group: c.group, spend, orders,
      aov: orders ? spend / orders : 0, first: c.first, last: c.last,
      tierSpend, tier, ytdTier: memTierOf(spend, c.group), next, nextMin, toNext: next ? Math.max(0, nextMin - tierSpend) : 0,
      seg1: seg.segment1, seg2: seg.segment2, refill: seg.refill, active: seg.days <= rules.s1Active, topChannel: c.topChannel,
      lastChannel: c.lastChannel, lastAdmin: c.lastAdmin
    };
  });
  // showYtdTier: ดู YTD ของปีปัจจุบัน -> แสดงยอด 12 เดือนและ Tier ที่คิดจาก YTD ไว้เทียบ (ปีที่ผ่านมา 2 แบบเท่ากัน)
  const data = { members, year, years: base.years, latest, tierWin, label, rangeText: rangeOf(win), tierText: rangeOf(tierWin), showYtdTier: !rolling && !pastYear, activeDays: rules.s1Active };
  memCache.key = key; memCache.data = data;
  return data;
}

// ตัวเลขสรุปตามกลุ่มเกณฑ์ที่เลือก (การ์ดระดับ, แถบสัดส่วน, ใกล้เลื่อนระดับ)
function memView(data) {
  const members = memState.group === 'all' ? data.members : data.members.filter(m => m.group.id === memState.group);
  const tiers = MEMBERSHIP_TIERS.map(t => {
    const list = members.filter(m => m.tier === t);
    return { tier: t, count: list.length, spend: list.reduce((a, m) => a + m.spend, 0), active: list.filter(m => m.active).length };
  });
  const totalSpend = members.reduce((a, m) => a + m.spend, 0);
  const nearUpgrade = members.filter(m => m.next && m.tierSpend >= m.nextMin * MEMBERSHIP_NEAR_UPGRADE).sort((a, b) => a.toNext - b.toNext);
  return { members, tiers, totalSpend, nearUpgrade };
}

// ช่วงยอดของระดับหนึ่งในกลุ่มเกณฑ์หนึ่ง เช่น "฿5,900 - ฿24,999"
function memTierRange(tier, group) {
  const i = MEMBERSHIP_TIERS.indexOf(tier);
  const above = i > 0 ? MEMBERSHIP_TIERS[i - 1] : null;
  const min = group.mins[tier.id];
  if (!above) return `ตั้งแต่ <b>${memMoney(min)}</b> ขึ้นไป`;
  if (min <= 0) return `ต่ำกว่า <b>${memMoney(group.mins[above.id])}</b>`;
  return `<b>${memMoney(min)} - ${memMoney(group.mins[above.id] - 1)}</b>`;
}

function memInjectStyles() {
  if (document.getElementById('membership-styles')) return;
  const style = document.createElement('style');
  style.id = 'membership-styles';
  style.textContent = `
    #view-membership { font-family: 'Bai Jamjuree', sans-serif; color: #1e293b; }
    .mem-hero { position: relative; overflow: hidden; border-radius: 24px; padding: 46px 24px 34px; margin-bottom: 34px; text-align: center;
      background: radial-gradient(circle at 12% 20%, rgba(217,95,29,0.16), rgba(217,95,29,0) 38%), radial-gradient(circle at 88% 80%, rgba(56,189,248,0.16), rgba(56,189,248,0) 40%), linear-gradient(135deg, #fff7f0 0%, #fdf2f8 50%, #eef6ff 100%); }
    .mem-hero-deco { position: absolute; color: #d95f1d; opacity: 0.18; pointer-events: none; }
    .mem-hero-icon { width: 58px; height: 58px; border-radius: 18px; margin: 0 auto 14px; background: #fff; color: #d95f1d; display: flex; align-items: center; justify-content: center; font-size: 24px; box-shadow: 0 8px 22px rgba(217,95,29,0.18); }
    .mem-hero h2 { margin: 0; font-family: 'Chakra Petch', 'Bai Jamjuree', sans-serif; font-size: 34px; font-weight: 800; color: #1e293b; letter-spacing: 0.2px; }
    .mem-crumb { margin-top: 8px; font-size: 12.5px; color: #64748b; }
    .mem-crumb a { color: #1e293b; font-weight: 600; text-decoration: none; cursor: pointer; }
    .mem-export-btn { position: relative; z-index: 1; margin-top: 16px; display: inline-flex; align-items: center; gap: 8px; padding: 9px 18px; border: none; border-radius: 999px; background: #1e293b; color: #fff; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; box-shadow: 0 6px 16px rgba(15,23,42,0.18); }
    .mem-export-btn:hover { background: #334155; }
    .mem-crumb b { color: #d95f1d; font-weight: 600; }
    .mem-hero-stats { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; margin-top: 24px; position: relative; z-index: 1; }
    .mem-hero-stat { background: rgba(255,255,255,0.85); border: 1px solid rgba(255,255,255,0.9); border-radius: 16px; padding: 12px 20px; min-width: 150px; box-shadow: 0 4px 14px rgba(15,23,42,0.05); }
    .mem-hero-stat span { display: block; font-size: 11.5px; color: #64748b; margin-bottom: 4px; }
    .mem-hero-stat b { font-family: 'Chakra Petch', 'Bai Jamjuree', sans-serif; font-size: 22px; font-weight: 800; color: #1e293b; }
    .mem-hero-stat b small { font-size: 12px; font-weight: 600; color: #64748b; margin-left: 4px; }

    .mem-section-head { text-align: center; margin: 0 auto 26px; max-width: 560px; }
    .mem-section-head h3 { margin: 0 0 8px; font-family: 'Chakra Petch', 'Bai Jamjuree', sans-serif; font-size: 26px; font-weight: 800; color: #1e293b; }
    .mem-section-head p { margin: 0; font-size: 13px; color: #64748b; line-height: 1.7; }

    .mem-tier-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 16px; margin-bottom: 36px; }
    @media (max-width: 1300px) { .mem-tier-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (max-width: 900px) { .mem-tier-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 600px) { .mem-tier-grid { grid-template-columns: 1fr; } }
    /* ตัวเลือกปี / กลุ่มเกณฑ์ ใต้หัวข้อ "ระดับสมาชิก" */
    .mem-controls { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 10px 18px; margin: -8px auto 24px; }
    .mem-seg { display: inline-flex; background: #fff; border: 1px solid #e2e8f0; border-radius: 999px; padding: 3px; gap: 2px; }
    .mem-seg button { border: none; background: transparent; color: #64748b; font: inherit; font-size: 12.5px; font-weight: 600; padding: 6px 14px; border-radius: 999px; cursor: pointer; }
    .mem-seg button.active { background: #1e293b; color: #fff; }
    .mem-controls label { font-size: 12.5px; font-weight: 600; color: #475569; display: inline-flex; align-items: center; gap: 8px; max-width: 100%; }
    @media (max-width: 600px) { .mem-seg { flex-wrap: wrap; justify-content: center; border-radius: 16px; } .mem-seg button { padding: 6px 11px; } }
    .mem-period-note { flex-basis: 100%; text-align: center; font-size: 12px; color: #64748b; }
    .mem-tier-band .mem-rule { display: block; }
    .mem-tier-band .mem-rule small { color: #94a3b8; font-weight: 600; }
    .mem-group-tag { display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; background: #f1f5f9; color: #475569; }
    .mem-group-tag.kides { background: #fef3c7; color: #92400e; }
    @media (max-width: 600px) { .mem-hero { padding-left: 16px !important; padding-right: 16px !important; } .mem-hero h2 { font-size: 27px; } .mem-hero-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .mem-hero-stat { min-width: 0; padding: 10px 12px; } .mem-hero-stat b { font-size: 19px; } }
    .mem-tier-card { background: #fff; border: 1px solid #eef2f7; border-radius: 20px; overflow: hidden; display: flex; flex-direction: column; text-align: center; position: relative; box-shadow: 0 6px 20px rgba(15,23,42,0.05); transition: transform .2s, box-shadow .2s; }
    .mem-tier-card:hover { transform: translateY(-4px); box-shadow: 0 16px 34px rgba(15,23,42,0.10); }
    .mem-tier-card.selected { box-shadow: 0 0 0 2px var(--tier), 0 16px 34px rgba(15,23,42,0.10); }
    .mem-ribbon { position: absolute; top: 16px; right: -36px; transform: rotate(45deg); background: #d95f1d; color: #fff; font-size: 10.5px; font-weight: 700; padding: 4px 40px; letter-spacing: 0.3px; }
    .mem-tier-top { padding: 22px 18px 16px; }
    .mem-tier-badge { width: 46px; height: 46px; border-radius: 50%; margin: 0 auto 10px; background: var(--tier-soft); color: var(--tier-fg); display: flex; align-items: center; justify-content: center; font-size: 18px; }
    .mem-tier-name { font-family: 'Bai Jamjuree', sans-serif; font-size: 20px; font-weight: 700; color: #1e293b; }
    .mem-tier-band { background: var(--tier-band); padding: 14px 18px; font-size: 12.5px; color: #475569; line-height: 1.6; min-height: 64px; display: flex; flex-direction: column; justify-content: center; }
    .mem-tier-band b { color: var(--tier-fg); }
    .mem-tier-price { padding: 18px 18px 6px; font-family: 'Bai Jamjuree', sans-serif; font-size: 30px; font-weight: 700; color: var(--tier-fg); line-height: 1; }
    .mem-tier-price small { display: block; margin-top: 6px; font-family: 'Bai Jamjuree', sans-serif; font-size: 11.5px; font-weight: 500; color: #94a3b8; }
    .mem-tier-list { list-style: none; margin: 10px 0 0; padding: 0 22px; text-align: left; flex: 1; }
    .mem-tier-list li { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px dashed #e2e8f0; font-size: 13px; color: #475569; }
    .mem-tier-list li i { width: 22px; height: 22px; border-radius: 50%; background: var(--tier-soft); color: var(--tier-fg); display: inline-flex; align-items: center; justify-content: center; font-size: 10px; flex-shrink: 0; }
    .mem-tier-list li b { margin-left: auto; color: #1e293b; font-weight: 700; white-space: nowrap; }
    .mem-tier-btn { margin: 16px auto 22px; border: none; background: var(--tier-soft); color: var(--tier-fg); font: inherit; font-size: 12.5px; font-weight: 700; padding: 9px 22px; border-radius: 999px; cursor: pointer; transition: background .2s, color .2s; }
    .mem-tier-btn:hover, .mem-tier-card.selected .mem-tier-btn { background: var(--tier); color: var(--tier-on); }

    .mem-panels { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 20px; margin-bottom: 26px; }
    @media (max-width: 1000px) { .mem-panels { grid-template-columns: 1fr; } }
    .mem-panel { background: #fff; border: 1px solid #eef2f7; border-radius: 20px; padding: 22px 24px; box-shadow: 0 6px 20px rgba(15,23,42,0.05); min-width: 0; }
    .mem-panel-title { font-size: 14.5px; font-weight: 700; color: #1e293b; display: flex; align-items: center; gap: 8px; margin: 0 0 4px; }
    .mem-panel-title::before { content: ''; width: 4px; height: 16px; border-radius: 2px; background: #d95f1d; }
    .mem-panel-sub { font-size: 12px; color: #64748b; margin: 0 0 16px 12px; }
    .mem-mix-row { margin-bottom: 16px; }
    .mem-mix-label { display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; color: #475569; margin-bottom: 6px; }
    .mem-mix-bar { display: flex; height: 26px; border-radius: 8px; overflow: hidden; gap: 2px; background: #fff; }
    .mem-mix-bar span { display: flex; align-items: center; justify-content: center; color: #fff; font-size: 11px; font-weight: 700; min-width: 0; white-space: nowrap; overflow: hidden; }
    .mem-legend { display: flex; flex-wrap: wrap; gap: 8px 16px; font-size: 12px; color: #475569; margin-top: 4px; }
    .mem-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
    .mem-insight { margin-top: 14px; background: #f8fafc; border-radius: 10px; padding: 10px 14px; font-size: 12.5px; color: #475569; line-height: 1.6; }
    .mem-insight b { color: #1e293b; }

    .mem-up-list { display: flex; flex-direction: column; gap: 10px; max-height: 250px; overflow-y: auto; padding-right: 4px; }
    .mem-up-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px 14px; border-radius: 14px; background: #fff7f0; }
    .mem-up-name { font-size: 13px; font-weight: 600; color: #1e293b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mem-up-need { font-size: 12px; font-weight: 700; color: #d95f1d; white-space: nowrap; }
    .mem-up-progress { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; font-size: 11px; color: #64748b; }
    .mem-up-progress .bar { flex: 1; height: 5px; border-radius: 3px; background: #e2e8f0; overflow: hidden; }
    .mem-up-progress .bar i { display: block; height: 100%; background: #d95f1d; border-radius: 3px; }
    .mem-empty { font-size: 12.5px; color: #94a3b8; text-align: center; padding: 30px 10px; }

    .mem-table-card { background: #fff; border: 1px solid #eef2f7; border-radius: 20px; box-shadow: 0 6px 20px rgba(15,23,42,0.05); overflow: hidden; }
    .mem-toolbar { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: center; justify-content: space-between; padding: 18px 22px 14px; }
    .mem-toolbar-left { display: flex; flex-direction: column; gap: 2px; }
    .mem-toolbar-right { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .mem-search { position: relative; }
    .mem-search i { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #94a3b8; font-size: 12px; }
    .mem-search input { padding: 8px 12px 8px 32px; border: 1px solid #e2e8f0; border-radius: 999px; font: inherit; font-size: 12.5px; width: 220px; max-width: 60vw; outline: none; background: #f8fafc; }
    .mem-search input:focus { border-color: #1e293b; background: #fff; }
    .mem-chip { border: 1px solid #e2e8f0; background: #fff; color: #475569; border-radius: 999px; padding: 6px 12px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
    .mem-chip.active { background: #1e293b; border-color: #1e293b; color: #fff; }
    .mem-select { border: 1px solid #e2e8f0; border-radius: 999px; padding: 7px 12px; font: inherit; font-size: 12px; font-weight: 600; color: #1e293b; background: #fff; cursor: pointer; }
    .mem-table-wrap { overflow-x: auto; }
    .mem-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 860px; }
    .mem-table th { text-align: left; font-size: 11.5px; font-weight: 700; color: #64748b; background: #f8fafc; padding: 10px 14px; border-top: 1px solid #eef2f7; border-bottom: 1px solid #eef2f7; white-space: nowrap; }
    .mem-table th.num, .mem-table td.num { text-align: right; }
    .mem-table td { padding: 12px 14px; border-bottom: 1px solid #f1f5f9; color: #334155; white-space: nowrap; }
    .mem-table tbody tr:hover td { background: #fbfcfe; }
    .mem-cust { display: flex; align-items: center; gap: 10px; }
    .mem-avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--tier-soft); color: var(--tier-fg); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px; flex-shrink: 0; }
    .mem-cust-name { font-weight: 600; color: #1e293b; max-width: 230px; overflow: hidden; text-overflow: ellipsis; }
    .mem-cust-phone { font-size: 11.5px; color: #94a3b8; }
    .mem-tier-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: var(--tier-soft); color: var(--tier-fg); }
    .mem-status { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; }
    .mem-next { font-size: 11.5px; color: #64748b; }
    .mem-pager { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding: 12px 22px 16px; font-size: 12px; color: #64748b; }
    .mem-pager-btns { display: flex; gap: 6px; }
    .mem-pager button { border: 1px solid #e2e8f0; background: #fff; border-radius: 8px; padding: 6px 12px; font: inherit; font-size: 12px; font-weight: 600; color: #1e293b; cursor: pointer; }
    .mem-pager button:disabled { opacity: .4; cursor: default; }
    /* แถวที่คลิกเปิดรายละเอียดลูกค้าได้ */
    .mem-row-link { cursor: pointer; }
    .mem-table tbody tr.mem-row-link:hover td { background: #fff7f0; }
    .mem-row-link:hover .mem-cust-name { color: #d95f1d; text-decoration: underline; }
    .mem-up-item.mem-row-link:hover { background: #ffeddc; }
    .mem-row-link:focus-visible { outline: 2px solid #d95f1d; outline-offset: -2px; }

    /* หน้ารายละเอียดลูกค้า */
    .mem-pf-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; margin-bottom: 18px; }
    .mem-pf-back { display: inline-flex; align-items: center; gap: 8px; border: 1px solid #e2e8f0; background: #fff; color: #1e293b; border-radius: 999px; padding: 8px 16px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
    .mem-pf-back:hover { border-color: #1e293b; }
    .mem-pf-head { display: flex; align-items: center; gap: 18px; padding: 24px; border-radius: 20px; margin-bottom: 18px; background: linear-gradient(135deg, var(--tier-band) 0%, #fff 70%); border: 1px solid #eef2f7; box-shadow: 0 6px 20px rgba(15,23,42,0.05); }
    .mem-pf-avatar { width: 62px; height: 62px; border-radius: 18px; flex-shrink: 0; background: var(--tier-soft); color: var(--tier-fg); display: flex; align-items: center; justify-content: center; font-size: 26px; }
    .mem-pf-head h2 { margin: 0 0 8px; font-family: 'Chakra Petch', 'Bai Jamjuree', sans-serif; font-size: 24px; font-weight: 800; color: #1e293b; overflow-wrap: anywhere; }
    .mem-pf-tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .mem-pf-summary { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 16px; padding: 16px 20px; margin-bottom: 18px; font-size: 13.5px; line-height: 1.7; color: #334155; display: flex; flex-direction: column; gap: 6px; }
    .mem-pf-summary > b:first-child { color: #1e293b; }
    .mem-pf-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 22px; }
    @media (max-width: 1100px) { .mem-pf-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 520px) { .mem-pf-kpis { grid-template-columns: 1fr; } .mem-pf-head { padding: 18px; } .mem-pf-head h2 { font-size: 20px; } }
    .mem-pf-kpi { background: #fff; border: 1px solid #eef2f7; border-radius: 16px; padding: 16px 18px; display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; box-shadow: 0 4px 14px rgba(15,23,42,0.04); min-width: 0; }
    .mem-pf-kpi > div:first-child { min-width: 0; }
    .mem-pf-kpi .lbl { display: block; font-size: 12px; color: #64748b; margin-bottom: 6px; }
    .mem-pf-kpi .val { display: block; font-family: 'Chakra Petch', 'Bai Jamjuree', sans-serif; font-size: 20px; font-weight: 800; color: #1e293b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mem-pf-kpi .sub { display: block; margin-top: 4px; font-size: 11.5px; color: #94a3b8; }
    .mem-pf-kpi .ico { width: 38px; height: 38px; border-radius: 12px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 15px; }
    .mem-pf-table { min-width: 0; }
    .mem-pf-table tr.cur td { background: #fff7f0; }
    .mem-pf-table small { color: #d95f1d; font-weight: 600; }
    .mem-pf-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
    .mem-pf-row span { color: #64748b; white-space: nowrap; }
    .mem-pf-row span i { width: 18px; margin-right: 6px; color: #94a3b8; }
    .mem-pf-row b { color: #1e293b; font-weight: 600; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .mem-pf-prod-head { margin: 16px 0 8px; font-size: 12px; font-weight: 700; color: #475569; }
    .mem-pf-prod { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto; align-items: center; gap: 10px; font-size: 12.5px; color: #334155; padding: 4px 0; }
    .mem-pf-prod span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mem-pf-prod .bar { height: 6px; border-radius: 3px; background: #e2e8f0; overflow: hidden; }
    .mem-pf-prod .bar i { display: block; height: 100%; background: #d95f1d; border-radius: 3px; }
    /* รายการสินค้ายาว ขึ้นบรรทัดใหม่แทนการตัดทิ้ง */
    .mem-table td.mem-pf-items { min-width: 220px; max-width: 460px; white-space: normal; overflow-wrap: anywhere; line-height: 1.5; }
    .mem-refill { display: flex; flex-wrap: wrap; gap: 4px; min-width: 120px; max-width: 240px; white-space: normal; }
    .mem-refill span { display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; color: #6d28d9; background: #ede9fe; }
    .mem-status-select { border: 1px solid #e2e8f0; border-radius: 8px; padding: 5px 8px; font: inherit; font-size: 12px; color: #334155; background: #fff; cursor: pointer; max-width: 160px; }
    .mem-status-select.set { border-color: #c7d2fe; background: #eef2ff; color: #3730a3; font-weight: 600; }
    .mem-owner { font-size: 12.5px; }
    .mem-owner small { display: block; color: #94a3b8; font-size: 11px; }
    .mem-owner .moved { color: #b45309; font-weight: 700; }
    .mem-check { width: 16px; height: 16px; cursor: pointer; accent-color: #1e293b; }
    .mem-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0 22px 12px; padding: 10px 14px; border-radius: 12px; background: #fff7f0; border: 1px solid #fde3cf; font-size: 12.5px; color: #475569; }
    .mem-bulk b { color: #1e293b; }
    .mem-btn { border: none; border-radius: 999px; padding: 7px 14px; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; background: #1e293b; color: #fff; }
    .mem-btn.light { background: #fff; color: #475569; border: 1px solid #e2e8f0; }
    .mem-btn:disabled { opacity: .5; cursor: default; }
    .mem-sheet-btn { display: inline-flex; align-items: center; gap: 6px; }
    #mem-toast { position: fixed; right: 20px; bottom: 20px; z-index: 9999; max-width: min(420px, calc(100vw - 40px)); padding: 12px 18px; border-radius: 12px; font-family: 'Bai Jamjuree', sans-serif; font-size: 13px; font-weight: 600; color: #fff; background: #15803d; box-shadow: 0 10px 28px rgba(15,23,42,0.22); opacity: 0; transform: translateY(10px); pointer-events: none; transition: opacity .2s, transform .2s; }
    #mem-toast.show { opacity: 1; transform: translateY(0); }
    #mem-toast.error { background: #b91c1c; }
    .mem-th-sort { cursor: pointer; user-select: none; }
    .mem-th-sort:hover, .mem-th-sort.active { color: #d95f1d; }
    .mem-note-cell { min-width: 200px; }
    .mem-note-input { width: 100%; min-width: 180px; box-sizing: border-box; border: 1px solid transparent; border-radius: 8px; padding: 6px 8px; font: inherit; font-size: 12.5px; color: #334155; background: #f8fafc; outline: none; text-overflow: ellipsis; }
    .mem-note-input:hover { border-color: #e2e8f0; }
    .mem-note-input:focus { border-color: #d95f1d; background: #fff; }
    .mem-note-input:disabled { opacity: .6; }
    .mem-contact { font-size: 12.5px; color: #334155; }
    .mem-pf-note { margin-bottom: 18px; }
    .mem-pf-note textarea { width: 100%; min-height: 90px; box-sizing: border-box; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; font: inherit; font-size: 13px; resize: vertical; outline: none; }
    .mem-pf-note textarea:focus { border-color: #d95f1d; }
    .mem-pf-save { border: none; background: #1e293b; color: #fff; border-radius: 999px; padding: 8px 20px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
    .mem-pf-save:disabled { opacity: .5; cursor: default; }
    .mem-note { font-size: 11.5px; color: #94a3b8; margin: 14px 2px 0; display: flex; gap: 6px; align-items: flex-start; }
  `;
  document.head.appendChild(style);
}

// --tier = สีแท่ง/กรอบ, --tier-fg = สีตัวอักษร/ไอคอน (Member สีอ่อนมาก จึงใช้ตัวอักษรเข้มกว่าแยกต่างหาก)
const memTierVars = (t) => `--tier:${t.color}; --tier-soft:${t.soft}; --tier-fg:${t.fg}; --tier-band:${t.band}; --tier-on:${t.onBar};`;

// Super Admin/CEO/Manager เห็นทั้งหน้า - Sales Admin เห็นตารางรายชื่อสมาชิก เพิ่ม Note และกดดูรายละเอียดลูกค้ารายคนได้
// (ไม่มีการ์ดสรุป) - ระดับสิทธิ์มาจากเซิร์ฟเวอร์ (lib/userStore.js membershipLevel ผ่าน /api/auth/me)
function memFullAccess() { return !!window.currentUser && window.currentUser.membershipLevel === 'full'; }
// ทุกคนที่เข้าหน้า MEMBERSHIP ได้ (ทั้ง full และ list) กดดูรายละเอียดลูกค้ารายคนได้
function memCanOpenCustomer() { return !!window.currentUser && !!window.currentUser.membershipLevel; }

function renderMembership() {
  const container = document.getElementById('view-membership');
  if (!container) return;
  memInjectStyles();
  const rows = window.rawData || (typeof rawData !== 'undefined' ? rawData : []);
  if (!rows.length) {
    container.innerHTML = `${memHeroHtml('')}
      <div class="mem-panel"><div class="mem-empty"><i class="fas fa-inbox" style="font-size:28px; display:block; margin-bottom:10px; color:#cbd5e1;"></i>ยังไม่มีข้อมูล หน้านี้ใช้ข้อมูลหลัก (Import data : CRM) ที่นำเข้าไว้</div></div>`;
    return;
  }
  const full = buildMembershipData();
  memLoadNotes();
  const fullAccess = memFullAccess();
  if (memState.customer && memCanOpenCustomer()) {
    const cust = memCache.base.byId.get(memState.customer);
    if (cust) { memRenderProfile(container, cust, full); return; }
    memState.customer = null; // ลูกค้าไม่อยู่ในข้อมูลชุดใหม่แล้ว -> กลับหน้ารายชื่อ
  }
  const data = memView(full);
  const total = data.members.length;
  const activeCount = data.members.filter(m => m.active).length;
  const avgSpend = total ? data.totalSpend / total : 0;
  const pct = (n, d) => d ? Math.round((n / d) * 100) : 0;
  const groupName = memState.group === 'all' ? 'CRM (ทุกกลุ่ม)' : memGroupById(memState.group).name;

  // การ์ดระดับแบบตารางแพ็กเกจ เรียงจากระดับเริ่มต้นไประดับสูงสุด (ซ้ายไปขวา) - เกณฑ์ยอดแสดงตามกลุ่มที่เลือก
  // (ทุกกลุ่ม = แสดงทั้ง 2 ชุด)
  const shownGroups = memState.group === 'all' ? MEMBERSHIP_GROUPS : [memGroupById(memState.group)];
  const tierCards = data.tiers.slice().reverse().map(t => {
    const i = MEMBERSHIP_TIERS.indexOf(t.tier);
    const rule = shownGroups.map(g => `<span class="mem-rule">${shownGroups.length > 1 ? `<small>${g.name}:</small> ` : 'ยอดซื้อ 12 เดือน '}${memTierRange(t.tier, g)}</span>`).join('');
    const avg = t.count ? t.spend / t.count : 0;
    return `
      <div class="mem-tier-card${memState.tier === t.tier.id ? ' selected' : ''}" style="${memTierVars(t.tier)}">
        ${i === 0 ? '<div class="mem-ribbon">ระดับสูงสุด</div>' : ''}
        <div class="mem-tier-top">
          <div class="mem-tier-badge"><i class="fas ${t.tier.icon}"></i></div>
          <div class="mem-tier-name">${t.tier.name}</div>
        </div>
        <div class="mem-tier-band"><span>${t.tier.th}</span><span>${rule}</span></div>
        <div class="mem-tier-price">${t.count.toLocaleString('th-TH')} คน<small>${pct(t.count, total)}% ของสมาชิก (${full.label})</small></div>
        <ul class="mem-tier-list">
          <li><i class="fas fa-check"></i>ยอดขายรวม<b>${memCompact(t.spend)}</b></li>
          <li><i class="fas fa-check"></i>สัดส่วนยอดขาย<b>${pct(t.spend, data.totalSpend)}%</b></li>
          <li><i class="fas fa-check"></i>ยอดเฉลี่ยต่อคน<b>${memCompact(avg)}</b></li>
          <li><i class="fas fa-check"></i>ซื้อใน ${full.activeDays} วัน (Active)<b>${pct(t.active, t.count)}%</b></li>
        </ul>
        <button type="button" class="mem-tier-btn" onclick="memShowTier('${t.tier.id}')">ดูรายชื่อสมาชิก</button>
      </div>`;
  }).join('');

  // แถบสัดส่วน 100%: จำนวนสมาชิก เทียบกับ ยอดขาย ของแต่ละระดับ (เห็นทันทีว่ากลุ่มเล็กสร้างยอดเท่าไร)
  const mixBar = (key) => `<div class="mem-mix-bar">${data.tiers.filter(t => t[key] > 0).map(t => {
    const p = (t[key] / (key === 'count' ? total : data.totalSpend)) * 100;
    return `<span style="width:${p}%; background:${t.tier.color}; color:${t.tier.onBar};" title="${t.tier.name}: ${p.toFixed(1)}%">${p >= 8 ? Math.round(p) + '%' : ''}</span>`;
  }).join('')}</div>`;
  const top = data.tiers.slice(0, 2);
  const topCount = top.reduce((a, t) => a + t.count, 0), topSpend = top.reduce((a, t) => a + t.spend, 0);

  const upList = data.nearUpgrade.length ? data.nearUpgrade.slice(0, 30).map(m => `
      <div class="mem-up-item mem-row-link" data-id="${memEsc(m.id)}" tabindex="0" title="คลิกเพื่อดูรายละเอียดลูกค้า" onclick="memOpenCustomer(this.dataset.id)" onkeydown="if(event.key==='Enter'){memOpenCustomer(this.dataset.id)}">
        <div class="mem-up-name" title="${memEsc(m.name)}">${memEsc(m.name)} <span class="mem-tier-pill" style="${memTierVars(m.tier)} margin-left:6px;">${m.tier.name} → ${m.next.name}</span></div>
        <div class="mem-up-need">อีก ${memMoney(m.toNext)}</div>
        <div class="mem-up-progress"><div class="bar"><i style="width:${Math.min(100, (m.tierSpend / m.nextMin) * 100)}%"></i></div>${memMoney(m.tierSpend)} / ${memMoney(m.nextMin)} · ${m.group.name}</div>
      </div>`).join('') : '<div class="mem-empty">ยังไม่มีลูกค้าที่ใกล้เลื่อนระดับ</div>';

  const yearSeg = full.years.map(y => `<button type="button" class="${y === full.year ? 'active' : ''}" onclick="memSetYear(${y})">${y === full.latest.y ? 'YTD ' + y : y}</button>`).join('');
  const periodSeg = [['rolling', 'Rolling 12 เดือน'], ['ytd', 'YTD']].map(([id, name]) =>
    `<button type="button" class="${memState.period === id ? 'active' : ''}" onclick="memSetPeriod('${id}')">${name}</button>`).join('');
  const segSelect = (key, name, segs) => `<select class="mem-select" onchange="memSetSegment('${key}', this.value)" aria-label="กรอง ${name}">
      <option value="all">${name}: ทั้งหมด</option>${segs.map(s => `<option value="${s}"${memState[key] === s ? ' selected' : ''}>${name}: ${s}</option>`).join('')}</select>`;
  // Group: CRM = ลูกค้าทุกกลุ่ม แล้วตามด้วยกลุ่ม Holista, Kides
  const groupSeg = [{ id: 'all', name: 'CRM' }].concat(MEMBERSHIP_GROUPS).map(g =>
    `<button type="button" class="${memState.group === g.id ? 'active' : ''}" onclick="memSetGroup('${g.id}')">${g.name}</button>`).join('');

  const tierChips = [{ id: 'all', name: 'ทั้งหมด' }].concat(MEMBERSHIP_TIERS).map(t =>
    `<button type="button" class="mem-chip${memState.tier === t.id ? ' active' : ''}" onclick="memSetTier('${t.id}')">${t.name}</button>`).join('');

  container.innerHTML = `
    ${memHeroHtml(!fullAccess ? '' : `
      <div class="mem-hero-stats">
        <div class="mem-hero-stat"><span>สมาชิก ${full.label} (${groupName})</span><b>${total.toLocaleString('th-TH')}<small>คน</small></b></div>
        <div class="mem-hero-stat"><span>Active (${full.activeDays} วัน)</span><b>${activeCount.toLocaleString('th-TH')}<small>${pct(activeCount, total)}%</small></b></div>
        <div class="mem-hero-stat"><span>ยอดซื้อ ${full.label}</span><b>${memCompact(data.totalSpend)}</b></div>
        <div class="mem-hero-stat"><span>ยอดเฉลี่ยต่อสมาชิก</span><b>${memCompact(avgSpend)}</b></div>
      </div>`)}

    ${fullAccess ? `<div class="mem-section-head">
      <h3>ระดับสมาชิก</h3>
      <p>ลูกค้าแต่ละคนได้ระดับตามยอดซื้อ 12 เดือนย้อนหลัง (Rolling: ${full.tierText}) ตามเกณฑ์ Customer Tier ของกลุ่ม Holista หรือ Kides
        (ลูกค้าที่ออเดอร์ส่วนใหญ่มาจาก ${MEMBERSHIP_KIDES_SUBCHANNELS.join(' / ')}) · ข้อมูลถึง ${memDateText(full.latest)}</p>
    </div>` : ''}
    <div class="mem-controls"${fullAccess ? '' : ' style="margin-top:0;"'}>
      <label>ช่วงที่ดู <span class="mem-seg">${periodSeg}</span></label>
      ${memState.period === 'ytd' ? `<label>ปี <span class="mem-seg">${yearSeg}</span></label>` : ''}
      <label>Group <span class="mem-seg">${groupSeg}</span></label>
      <span class="mem-period-note">ยอดซื้อ ${full.rangeText} · Tier ยึดยอด 12 เดือน${full.showYtdTier ? ` (${full.tierText})` : ''}</span>
    </div>

    ${fullAccess ? `<div class="mem-tier-grid">${tierCards}</div>

    <div class="mem-panels">
      <div class="mem-panel">
        <div class="mem-panel-title">สัดส่วนสมาชิก vs ยอดขาย</div>
        <p class="mem-panel-sub">แต่ละระดับมีสมาชิกกี่ % และสร้างยอดขายกี่ % ของทั้งหมด</p>
        <div class="mem-mix-row"><div class="mem-mix-label"><span>จำนวนสมาชิก</span><span>${total.toLocaleString('th-TH')} คน</span></div>${mixBar('count')}</div>
        <div class="mem-mix-row"><div class="mem-mix-label"><span>ยอดขาย</span><span>${memMoney(data.totalSpend)}</span></div>${mixBar('spend')}</div>
        <div class="mem-legend">${MEMBERSHIP_TIERS.map(t => `<span><i style="background:${t.color}"></i>${t.name}</span>`).join('')}</div>
        <div class="mem-insight"><i class="fas fa-lightbulb" style="color:#d95f1d; margin-right:6px;"></i>สมาชิก <b>Diamond + Platinum</b> มี <b>${pct(topCount, total)}%</b> ของสมาชิกทั้งหมด แต่สร้างยอดขาย <b>${pct(topSpend, data.totalSpend)}%</b></div>
      </div>
      <div class="mem-panel">
        <div class="mem-panel-title">ใกล้เลื่อนระดับ</div>
        <p class="mem-panel-sub">ยอดซื้อ 12 เดือน (${full.tierText}) ถึง ${Math.round(MEMBERSHIP_NEAR_UPGRADE * 100)}% ของเกณฑ์ระดับถัดไปแล้ว (${data.nearUpgrade.length.toLocaleString('th-TH')} คน) เหมาะกับการกระตุ้นให้ซื้อเพิ่ม</p>
        <div class="mem-up-list">${upList}</div>
      </div>
    </div>` : ''}

    <div class="mem-table-card">
      <div class="mem-toolbar">
        <div class="mem-toolbar-left"><div class="mem-panel-title">รายชื่อสมาชิก</div><span id="mem-count" style="font-size:12px; color:#64748b; margin-left:12px;"></span>${memCanOpenCustomer() ? `<span style="font-size:11.5px; color:#94a3b8; margin-left:12px;"><i class="fas fa-hand-pointer"></i> คลิกที่รายชื่อเพื่อดูรายละเอียดลูกค้า</span>` : ''}</div>
        <div class="mem-toolbar-right">
          <div class="mem-search"><i class="fas fa-magnifying-glass"></i><input id="mem-search" type="search" placeholder="ค้นหาชื่อหรือเบอร์โทร" value="${memEsc(memState.search)}" oninput="memSetSearch(this.value)" aria-label="ค้นหาสมาชิก"></div>
          ${tierChips}
          ${segSelect('seg1', 'Segment 1', ['NEW', 'ACTIVE', 'RISK', 'CHURN'])}
          ${segSelect('seg2', 'Segment 2', ['NEW', 'ACTIVE', 'REFILL', 'RISK', 'CHURN'])}
          ${memCanAssign() ? memOwnerSelect(full) : ''}
          <select class="mem-select" onchange="memSetSort(this.value)" aria-label="เรียงตาม">
            <option value="priority"${memState.sort === 'priority' ? ' selected' : ''}>เรียง: ลำดับความสำคัญ</option>
            <option value="spend"${memState.sort === 'spend' ? ' selected' : ''}>เรียง: ยอดซื้อ</option>
            <option value="orders"${memState.sort === 'orders' ? ' selected' : ''}>เรียง: จำนวนออเดอร์</option>
            <option value="recent"${memState.sort === 'recent' ? ' selected' : ''}>เรียง: ซื้อล่าสุด</option>
            <option value="next"${memState.sort === 'next' ? ' selected' : ''}>เรียง: ระดับถัดไป (น้อยไปมาก)</option>
            <option value="next-desc"${memState.sort === 'next-desc' ? ' selected' : ''}>เรียง: ระดับถัดไป (มากไปน้อย)</option>
          </select>
          ${memSheetCanSync() ? `<button type="button" class="mem-btn light mem-sheet-btn" id="mem-sheet-btn" onclick="memSyncSheet()" title="เขียนลูกค้าทุกคน (เรียงตามลำดับความสำคัญ) พร้อมยอด 12 เดือน สถานะ และ Note ลงชีต Google Membership"><i class="fas fa-table"></i> อัปเดตชีต Membership</button>` : ''}
        </div>
      </div>
      <div id="mem-bulk"></div>
      <div class="mem-table-wrap"><table class="mem-table">
        <thead><tr>${memCanAssign() ? '<th><input type="checkbox" class="mem-check" id="mem-check-page" onclick="memTogglePage(this.checked)" aria-label="เลือกทั้งหน้า"></th>' : ''}<th>Member</th><th title="คิดจากยอดซื้อ 12 เดือนย้อนหลัง">Tier (Rolling)</th><th>Group</th>${full.showYtdTier ? '<th class="num">ยอด 12 เดือน</th>' : ''}<th class="num">ยอดซื้อ ${full.label}</th>${full.showYtdTier ? '<th title="ถ้าคิดจากยอดตั้งแต่ต้นปีอย่างเดียว">Tier (YTD)</th>' : ''}<th class="num">ออเดอร์</th><th class="num">ยอดต่อบิล</th><th>ซื้อล่าสุด</th><th title="Standard Period">Segment 1</th><th title="Dynamic Refill - ดูรอบเติมทีละสินค้า">Segment 2</th><th title="สินค้าที่ถึงรอบเติม (Segment 2 ของสินค้านั้นเป็น REFILL)">สินค้าใกล้หมด</th><th>ช่องทางล่าสุด</th><th title="แอดมินของออเดอร์ล่าสุด">แอดมินล่าสุด</th>
          <th class="mem-th-sort${memState.sort === 'next' || memState.sort === 'next-desc' ? ' active' : ''}" onclick="memToggleNextSort()" title="คลิกเพื่อเรียงตามยอดที่ต้องซื้อเพิ่ม (น้อยไปมาก / มากไปน้อย)">ระดับถัดไป <i class="fas ${memState.sort === 'next' ? 'fa-sort-up' : memState.sort === 'next-desc' ? 'fa-sort-down' : 'fa-sort'}"></i></th>
          ${memCanAssign() ? '<th title="แอดมินที่ดูแลลูกค้าคนนี้ (มอบหมายแล้ว = ย้ายจากแอดมินตามออเดอร์)">ผู้ดูแล</th>' : ''}<th>สถานะ</th><th>Note</th><th title="คนที่บันทึก Note/สถานะล่าสุด">ติดต่อล่าสุด</th></tr></thead>
        <tbody id="mem-tbody"></tbody>
      </table></div>
      <div class="mem-pager" id="mem-pager"></div>
    </div>
    <p class="mem-note"><i class="fas fa-circle-info"></i><span>Tier คิดจากยอดซื้อ 12 เดือนย้อนหลัง (${full.tierText}) เสมอ · รายชื่อ ยอดซื้อ ออเดอร์ และยอดต่อบิลเป็นของช่วงที่ดู (${full.rangeText}) · Segment 1/2 นับจากวันที่ซื้อล่าสุดเทียบกับวันที่ล่าสุดในข้อมูล (${memDateText(full.latest)}) · เบอร์โทรแสดงแบบปิดบางส่วน</span></p>
  `;
  memRenderTable();
}

// เปิดจากเมนู MEMBERSHIP = แท็บแยก (/membership หลัง login ที่ /membership-login) แสดงหน้านี้หน้าเดียว ไม่มีเมนูด้านซ้าย
// จึงต้องมีลิงก์กลับ Dashboard และปุ่ม Export ของตัวเอง (เฉพาะ Role ที่มีสิทธิ์ export)
function memStandalone() { return document.documentElement.classList.contains('membership-only'); }
const memCan = (feature) => typeof window.qmCan === 'function' && window.qmCan(feature);
function memCanExport() { return memStandalone() && memCan('export'); }
// มอบหมายผู้ดูแล (Manager / Super Admin หรือ Role ที่ตั้งสิทธิ์ assign ไว้)
function memCanAssign() { return memCan('assign'); }

// หัวหน้าเพจ (ใช้ทั้งตอนมีข้อมูลและยังไม่มีข้อมูล) - extra = ส่วนที่ต่อท้ายใต้ชื่อหน้า เช่นตัวเลขสรุป
function memHeroHtml(extra) {
  return `
    <div class="mem-hero">
      <i class="fas fa-heart mem-hero-deco" style="top:26px; left:9%; font-size:30px; transform:rotate(-14deg);"></i>
      <i class="fas fa-star mem-hero-deco" style="top:62px; right:11%; font-size:22px; color:#38bdf8;"></i>
      <i class="fas fa-crown mem-hero-deco" style="bottom:26px; left:16%; font-size:20px; color:#1e293b; opacity:0.10;"></i>
      <i class="fas fa-heart mem-hero-deco" style="bottom:40px; right:20%; font-size:16px; color:#8b5cf6;"></i>
      <div class="mem-hero-icon"><i class="fas fa-user-tag"></i></div>
      <h2>Membership Levels</h2>
      <div class="mem-crumb">${memCrumbHome()}<b>Membership</b></div>
      ${memCanExport() ? '<button type="button" class="mem-export-btn" onclick="exportCurrentView()"><i class="fas fa-file-export"></i> Export รายชื่อสมาชิก</button>' : ''}
      ${extra}
    </div>`;
}

// ปุ่ม "ดูรายชื่อสมาชิก" บนการ์ด: กรองตารางเป็นระดับนั้น แล้วเลื่อนลงไปที่ตาราง
function memShowTier(id) {
  memState.tier = id; memState.page = 1;
  renderMembership();
  const table = document.querySelector('.mem-table-card');
  if (table) table.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function memFilteredMembers() {
  const data = memView(buildMembershipData());
  const q = memState.search.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  let list = data.members.filter(m => {
    if (memState.tier !== 'all' && m.tier.id !== memState.tier) return false;
    if (memState.seg1 !== 'all' && m.seg1 !== memState.seg1) return false;
    if (memState.seg2 !== 'all' && m.seg2 !== memState.seg2) return false;
    if (memState.owner !== 'all') {
      const a = memAssignmentOf(m.id);
      if (memState.owner === '__assigned' ? !a : memState.owner === '__none' ? !!a : memOwnerOf(m) !== memState.owner) return false;
    }
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || (qDigits.length >= 3 && String(m.phone).replace(/\D/g, '').includes(qDigits));
  });
  const lastVal = (m) => m.last ? m.last.val : 0;
  const sorters = {
    priority: memPriorityCompare,
    spend: (a, b) => b.spend - a.spend,
    orders: (a, b) => b.orders - a.orders || b.spend - a.spend,
    recent: (a, b) => lastVal(b) - lastVal(a),
    // ยอดที่ต้องซื้อเพิ่มถึงระดับถัดไป - คนที่อยู่ระดับสูงสุดแล้ว (ไม่มีระดับถัดไป) อยู่ท้ายสุดทั้ง 2 ทิศ
    next: (a, b) => (a.next ? a.toNext : Infinity) - (b.next ? b.toNext : Infinity),
    'next-desc': (a, b) => (b.next ? b.toNext : -Infinity) - (a.next ? a.toNext : -Infinity)
  };
  return list.sort(sorters[memState.sort] || sorters.priority);
}

// ลำดับความสำคัญ: 1) Segment 2 = REFILL (สินค้าใกล้หมด) ก่อน 2) ระดับที่ใกล้ระดับถัดไปที่สุด Platinum -> Gold -> Silver -> Junior
// (Diamond ไม่มีระดับถัดไป อยู่ท้าย) 3) ยอดที่ขาดถึงระดับถัดไป น้อยไปมาก 4) ยอดซื้อมากไปน้อย
const memTierRank = (m) => (m.next ? MEMBERSHIP_TIERS.indexOf(m.tier) : MEMBERSHIP_TIERS.length);
function memPriorityCompare(a, b) {
  return (b.seg2 === 'REFILL') - (a.seg2 === 'REFILL') || memTierRank(a) - memTierRank(b) || a.toNext - b.toNext || b.spend - a.spend;
}

function memRenderTable() {
  const tbody = document.getElementById('mem-tbody');
  if (!tbody) return;
  const showYtdTier = buildMembershipData().showYtdTier;
  const list = memFilteredMembers();
  const pages = Math.max(1, Math.ceil(list.length / MEMBERSHIP_PAGE_SIZE));
  if (memState.page > pages) memState.page = pages;
  const start = (memState.page - 1) * MEMBERSHIP_PAGE_SIZE;
  const pageRows = list.slice(start, start + MEMBERSHIP_PAGE_SIZE);
  const canAssign = memCanAssign();
  const cols = 16 + (showYtdTier ? 2 : 0) + (canAssign ? 2 : 0);
  tbody.innerHTML = pageRows.length ? pageRows.map(m => `
    <tr${memCanOpenCustomer() ? ` class="mem-row-link" data-id="${memEsc(m.id)}" tabindex="0" title="คลิกเพื่อดูรายละเอียดลูกค้า" onclick="memOpenCustomer(this.dataset.id)" onkeydown="if(event.key==='Enter'){memOpenCustomer(this.dataset.id)}"` : ''}>
      ${canAssign ? `<td onclick="event.stopPropagation()"><input type="checkbox" class="mem-check" data-id="${memEsc(m.id)}" ${memState.selected.has(m.id) ? 'checked' : ''} onclick="event.stopPropagation(); memToggleSelect(this.dataset.id, this.checked)" aria-label="เลือก ${memEsc(m.name)}"></td>` : ''}
      <td><div class="mem-cust"><div class="mem-avatar" style="${memTierVars(m.tier)}">${memEsc(m.name.trim().charAt(0) || '?')}</div><div><div class="mem-cust-name" title="${memEsc(m.name)}">${memEsc(m.name)}</div><div class="mem-cust-phone">${memEsc(memMaskPhone(m.phone))}</div></div></div></td>
      <td><span class="mem-tier-pill" style="${memTierVars(m.tier)}"><i class="fas ${m.tier.icon}"></i>${m.tier.name}</span></td>
      <td><span class="mem-group-tag${m.group.id === 'kides' ? ' kides' : ''}">${m.group.name}</span></td>
      ${showYtdTier ? `<td class="num">${memMoney(m.tierSpend)}</td>` : ''}
      <td class="num"><b>${memMoney(m.spend)}</b></td>
      ${showYtdTier ? `<td><span class="mem-tier-pill" style="${memTierVars(m.ytdTier)}">${m.ytdTier.name}</span></td>` : ''}
      <td class="num">${m.orders.toLocaleString('th-TH')}</td>
      <td class="num">${memMoney(m.aov)}</td>
      <td>${memDateText(m.last)}</td>
      <td>${memSegPill(m.seg1)}</td><td>${memSegPill(m.seg2)}</td>
      <td>${m.refill.length ? `<div class="mem-refill">${m.refill.map(p => `<span>${memEsc(p)}</span>`).join('')}</div>` : '<span style="color:#cbd5e1;">-</span>'}</td>
      <td>${memEsc(m.lastChannel || '-')}</td>
      <td>${memEsc(m.lastAdmin || '-')}</td>
      <td class="mem-next">${m.next ? 'อีก ' + memMoney(m.toNext) + ' → ' + m.next.name : 'ระดับสูงสุด'}</td>
      ${canAssign ? `<td class="mem-owner">${memOwnerHtml(m)}</td>` : ''}
      <td onclick="event.stopPropagation()">${memStatusSelect(m.id)}</td>
      <td class="mem-note-cell" onclick="event.stopPropagation()">${memNoteInput(m.id, 'mem-note-input')}</td>
      <td class="mem-contact">${memContactText(m.id)}</td>
    </tr>`).join('') : `<tr><td colspan="${cols}"><div class="mem-empty">ไม่พบสมาชิกตามที่ค้นหา</div></td></tr>`;
  memRenderBulk(list);
  const pageCheck = document.getElementById('mem-check-page');
  if (pageCheck) pageCheck.checked = pageRows.length > 0 && pageRows.every(m => memState.selected.has(m.id));
  const countEl = document.getElementById('mem-count');
  if (countEl) countEl.textContent = list.length.toLocaleString('th-TH') + ' คน';
  const pager = document.getElementById('mem-pager');
  if (pager) {
    pager.innerHTML = `<span>แสดง ${list.length ? (start + 1).toLocaleString('th-TH') : 0}-${(start + pageRows.length).toLocaleString('th-TH')} จาก ${list.length.toLocaleString('th-TH')} คน</span>
      <div class="mem-pager-btns"><button type="button" onclick="memSetPage(${memState.page - 1})" ${memState.page <= 1 ? 'disabled' : ''}><i class="fas fa-chevron-left"></i> ก่อนหน้า</button>
      <span style="align-self:center; padding:0 6px;">หน้า ${memState.page} / ${pages}</span>
      <button type="button" onclick="memSetPage(${memState.page + 1})" ${memState.page >= pages ? 'disabled' : ''}>ถัดไป <i class="fas fa-chevron-right"></i></button></div>`;
  }
}

// หัวคอลัมน์ "ระดับถัดไป": คลิกครั้งแรก = น้อยไปมาก คลิกอีกครั้ง = มากไปน้อย
function memToggleNextSort() {
  memState.sort = memState.sort === 'next' ? 'next-desc' : 'next';
  memState.page = 1;
  renderMembership();
}

// ===== Note / สถานะ / ผู้ดูแล ของ Member (api/notes - เก็บในระบบ) =====
// "ติดต่อล่าสุด" = ชื่อคนที่บันทึก Note/สถานะล่าสุด (เซิร์ฟเวอร์ใส่จากบัญชีที่ login ไม่ได้มาจากเบราว์เซอร์)
let memNotesLoading = false;
const memGetJson = (url) => fetch(url, { credentials: 'same-origin' }).then(res => res.ok ? res.json() : Promise.reject(new Error('HTTP ' + res.status)));
function memLoadNotes() {
  if (memState.notes || memNotesLoading) return;
  memNotesLoading = true;
  Promise.all([
    memGetJson('/api/notes').catch(err => { console.error('[Membership] โหลด Note ไม่สำเร็จ', err); return {}; }),
    memGetJson('/api/notes/status-options').catch(() => []),
    memGetJson('/api/notes?resource=assign').then(d => d.assignments || {}).catch(() => ({}))
  ]).then(([notes, options, assignments]) => {
    memState.notes = notes || {};
    memState.statusOptions = Array.isArray(options) ? options : [];
    memState.assignments = assignments;
    renderMembership();
  }).finally(() => { memNotesLoading = false; });
}
const memNoteOf = (id) => (memState.notes && memState.notes[id]) || null;

// ข้อความแจ้งผลมุมล่างขวา (หน้า Membership แยกแท็บ ไม่มี toast ของหน้า Settings ให้ใช้)
function memToast(msg, type) {
  let box = document.getElementById('mem-toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'mem-toast';
    box.setAttribute('role', 'status');
    document.body.appendChild(box);
  }
  box.textContent = msg;
  box.className = 'show ' + (type === 'error' ? 'error' : 'success');
  clearTimeout(memToast.timer);
  memToast.timer = setTimeout(() => { box.className = ''; }, type === 'error' ? 6000 : 3000);
}

function memNoteDateText(iso) {
  const d = iso ? new Date(iso) : null;
  return d && !isNaN(d) ? d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

function memContactText(id) {
  const n = memNoteOf(id);
  if (!n || !n.updatedBy) return '<span style="color:#cbd5e1;">-</span>';
  return `<span title="บันทึก Note ล่าสุด ${memEsc(memNoteDateText(n.updatedAt))}">${memEsc(n.updatedBy)}</span>`;
}

// ช่องพิมพ์ Note: กด Enter หรือคลิกออกนอกช่อง = บันทึก (เฉพาะเมื่อข้อความเปลี่ยน)
function memNoteInput(id, cls) {
  const n = memNoteOf(id);
  const loading = memState.notes === null;
  return `<input type="text" class="${cls}" data-id="${memEsc(id)}" value="${memEsc(n ? n.note : '')}" maxlength="5000"
    placeholder="${loading ? 'กำลังโหลด...' : 'เพิ่ม Note...'}" ${loading ? 'disabled' : ''} aria-label="Note ของ Member"
    title="${memEsc(n && n.note ? n.note : 'พิมพ์ Note แล้วกด Enter เพื่อบันทึก')}"
    onclick="event.stopPropagation()" onkeydown="event.stopPropagation(); if(event.key==='Enter'){this.blur()}"
    onchange="memSaveNote(this.dataset.id, this.value, this)">`;
}

// statuses: undefined = คงสถานะเดิม / text: undefined = คง Note เดิม - บันทึกแล้วส่งแถวของ Member คนนี้ไปที่แท็บ Membership ของชีตด้วย
function memSaveNote(id, text, input, statuses) {
  const base = memCache.base;
  const c = base && base.byId.get(id);
  if (!c) return;
  const prev = memNoteOf(id);
  if (input) input.disabled = true;
  const toast = memToast;
  const what = text === undefined ? 'สถานะ' : ' Note ';
  fetch('/api/notes', {
    method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerKey: id, customerName: c.name,
      note: text === undefined ? (prev ? prev.note : '') : String(text || '').trim(),
      statuses: statuses === undefined ? (prev ? prev.statuses : '') : statuses,
      sheetRow: memSheetRowOf(id)
    })
  }).then(res => res.json().catch(() => ({})).then(data => {
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  })).then(saved => {
    const sheet = saved.sheet || {};
    delete saved.sheet;
    memState.notes = Object.assign({}, memState.notes, { [id]: saved });
    if (sheet.status === 'error') toast('บันทึก' + what + 'แล้ว แต่อัปเดตชีต Membership ไม่ได้: ' + sheet.error, 'error');
    else toast('บันทึก' + what + 'แล้ว' + (sheet.status === 'ok' ? ' (อัปเดตชีต Membership แล้ว)' : ''), 'success');
    renderMembership();
  }).catch(err => {
    toast('บันทึก' + what + 'ไม่สำเร็จ: ' + err.message, 'error');
    if (input) input.disabled = false;
  });
}

// กล่อง Note ในหน้ารายละเอียด Member
function memSaveProfileNote(id) {
  const box = document.getElementById('mem-pf-note');
  if (box) memSaveNote(id, box.value, box);
}

function memSetTier(id) {
  memState.tier = memState.tier === id && id !== 'all' ? 'all' : id;
  memState.page = 1;
  renderMembership();
}
function memSetGroup(id) { memState.group = id; memState.tier = 'all'; memState.page = 1; renderMembership(); }
function memSetPeriod(p) { memState.period = p; memState.page = 1; renderMembership(); }
function memSetSegment(key, v) { memState[key] = v; memState.page = 1; memRenderTable(); }
function memSetYear(y) { memState.year = Number(y); memState.page = 1; renderMembership(); }
function memSetSearch(v) { memState.search = v; memState.page = 1; memRenderTable(); }
function memSetSort(v) { memState.sort = v; memState.page = 1; memRenderTable(); }
function memSetOwner(v) { memState.owner = v; memState.page = 1; memRenderTable(); }
function memSetPage(p) { memState.page = p; memRenderTable(); }

// ===== รายละเอียดลูกค้ารายบุคคล (แบบหน้า Customer Profile ของ InsightHub) =====
// คลิกรายชื่อในตาราง/รายการ "ใกล้เลื่อนระดับ" -> แสดงข้อมูลของลูกค้าคนนั้นแทนหน้ารายชื่อ (ปุ่มย้อนกลับพากลับไปที่เดิม)
// ทุกตัวเลขคำนวณจากออเดอร์ของลูกค้าคนนั้นในข้อมูลหลักชุดเดียวกับหน้ารายชื่อ
const MEMBERSHIP_HISTORY_SIZE = 15;

function memOpenCustomer(id) {
  if (!id || !memCanOpenCustomer()) return;
  memState.listScroll = window.scrollY || 0;
  memState.customer = id; memState.historyAll = false;
  renderMembership();
  window.scrollTo(0, 0);
}
function memCloseCustomer() {
  memState.customer = null;
  renderMembership();
  window.scrollTo(0, memState.listScroll || 0);
}
function memToggleHistory() { memState.historyAll = !memState.historyAll; renderMembership(); }

// รวมแถวของลูกค้าเป็นรายออเดอร์ (แถวที่เลขออเดอร์เดียวกัน = ออเดอร์เดียว, ไม่มีคอลัมน์เลขออเดอร์ = แถวละออเดอร์)
// พร้อมสินค้า/ช่องทางที่ซื้อบ่อย ครั้งแรก/ล่าสุด และระยะห่างเฉลี่ยระหว่างการซื้อ
function memCustomerDetail(c) {
  const hasOrderCol = typeof getOrderIdColumnKey === 'function' && !!getOrderIdColumnKey();
  const orders = new Map(), products = {};
  c.rows.forEach((row, i) => {
    const d = parseDate(window.getRowDateStr(row));
    const dd = d ? { y: d.y, m: d.m, d: d.d, val: d.y * 10000 + d.m * 100 + d.d } : null;
    const oid = hasOrderCol ? getOrderId(row) : '';
    const key = oid ? 'o|' + oid : 'r|' + i;
    let o = orders.get(key);
    if (!o) {
      o = { oid, date: dd, amount: 0, items: [], channel: '', admin: '' };
      orders.set(key, o);
    }
    if (dd && (!o.date || dd.val < o.date.val)) o.date = dd;
    o.amount += getRowRevenueOrZero(row);
    const prod = typeof getNormalizedProduct === 'function' ? getNormalizedProduct(row) : String(getRowValue(row, ['Product', 'ชื่อสินค้า']) || '').trim();
    const sub = typeof getNormalizedSubProduct === 'function' ? getNormalizedSubProduct(row) : '';
    const label = sub && sub !== 'Unknown' ? sub : (prod && prod !== 'Unknown' ? prod : '');
    if (label && o.items.indexOf(label) === -1) o.items.push(label);
    if (prod && prod !== 'Unknown') products[prod] = (products[prod] || 0) + 1;
    if (!o.channel) {
      const ch = typeof getNormalizedChannel === 'function' ? getNormalizedChannel(getRowValue(row, ['ช่องทาง', 'Channel']), row) : '';
      const subCh = typeof getNormalizedSubChannel === 'function' ? String(getNormalizedSubChannel(row) || '').trim() : '';
      o.channel = [ch, subCh && subCh !== ch && subCh !== 'Unknown' ? subCh : ''].filter(Boolean).join(' · ');
    }
    if (!o.admin && typeof getNormalizedAdmin === 'function') o.admin = String(getNormalizedAdmin(row) || '').trim();
  });
  const list = Array.from(orders.values()).sort((a, b) => (b.date ? b.date.val : -1) - (a.date ? a.date.val : -1));
  const dated = list.filter(o => o.date).slice().reverse(); // เก่า -> ใหม่
  const firstOrder = dated[0] || null, lastOrder = dated[dated.length - 1] || null;
  // ระยะห่างเฉลี่ยระหว่างวันที่ซื้อ (นับวันที่ไม่ซ้ำ) -> คาดการณ์วันซื้อครั้งถัดไป
  const days = Array.from(new Set(dated.map(o => memToTime(o.date)))).sort((a, b) => a - b);
  let avgGap = null, next = null;
  if (days.length >= 2) {
    avgGap = (days[days.length - 1] - days[0]) / 86400000 / (days.length - 1);
    const t = new Date(days[days.length - 1] + Math.round(avgGap) * 86400000);
    next = { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  const topProducts = Object.keys(products).sort((a, b) => products[b] - products[a]).slice(0, 5).map(p => ({ name: p, count: products[p] }));
  return { orders: list, firstOrder, lastOrder, avgGap, next, topProducts };
}

function memRenderProfile(container, c, full) {
  const det = memCustomerDetail(c);
  const latestTime = memToTime(full.latest);
  const ytdYear = memState.period === 'ytd' ? full.year : null;
  const roll = memSumWindow(c, full.tierWin); // ยอด 12 เดือนที่ใช้จัด Tier - ช่วงเดียวกับหน้ารายชื่อ
  const tier = memTierOf(roll.spend, c.group);
  const tierIdx = MEMBERSHIP_TIERS.indexOf(tier);
  const nextTier = tierIdx > 0 ? MEMBERSHIP_TIERS[tierIdx - 1] : null;
  const toNext = nextTier ? Math.max(0, c.group.mins[nextTier.id] - roll.spend) : 0;
  const { days, segment1, segment2 } = memSegmentsOf(c, full.latest);
  const yearsAsc = Object.keys(c.spendByYear).map(Number).sort((a, b) => a - b);
  const lifeSpend = yearsAsc.reduce((a, y) => a + c.spendByYear[y], 0);
  const lifeOrders = yearsAsc.reduce((a, y) => a + (c.ordersByYear[y] || 0), 0);
  const lifeAov = lifeOrders ? lifeSpend / lifeOrders : 0;
  const favorite = det.topProducts[0] ? det.topProducts[0].name : '-';
  const nextPast = det.next && latestTime !== null && memToTime(det.next) < latestTime;
  const note = memNoteOf(c.id);
  const refillText = (memSegmentsOf(c, full.latest).refill || []).join(', ');

  const kpi = (label, value, icon, color, bg, sub) => `
    <div class="mem-pf-kpi"><div><span class="lbl">${label}</span><span class="val">${value}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</div>
      <div class="ico" style="color:${color}; background:${bg};"><i class="fas ${icon}"></i></div></div>`;
  const row = (icon, label, value) => `<div class="mem-pf-row"><span><i class="fas ${icon}"></i>${label}</span><b title="${memEsc(value)}">${memEsc(value || '-')}</b></div>`;

  const yearRows = full.years.slice().sort((a, b) => b - a).map(y => {
    const amt = c.spendByYear[y] || 0;
    const t = amt > 0 ? memTierOf(amt, c.group) : null;
    return `<tr${y === ytdYear ? ' class="cur"' : ''}><td><b>${y}</b>${y === full.latest.y ? ' <small>(YTD)</small>' : ''}</td><td class="num">${(c.ordersByYear[y] || 0).toLocaleString('th-TH')}</td>
      <td class="num"><b style="color:${amt > 0 ? '#1e293b' : '#94a3b8'}">${amt > 0 ? memMoney(amt) : '-'}</b></td>
      <td>${t ? `<span class="mem-tier-pill" style="${memTierVars(t)}"><i class="fas ${t.icon}"></i>${t.name}</span>` : '-'}</td></tr>`;
  }).join('');

  const shown = memState.historyAll ? det.orders : det.orders.slice(0, MEMBERSHIP_HISTORY_SIZE);
  const histRows = shown.map(o => `
    <tr><td>${memDateText(o.date)}</td><td>${memEsc(o.oid || '-')}</td>
      <td class="mem-pf-items" title="${memEsc(o.items.join(', '))}">${memEsc(o.items.join(', ') || '-')}</td>
      <td>${memEsc(o.channel || '-')}</td><td>${memEsc(o.admin || '-')}</td><td class="num"><b>${memMoney(o.amount)}</b></td></tr>`).join('');

  const summary = [
    `ระดับสมาชิก (ยอด 12 เดือน ${full.tierText}): <b>${tier.name}</b> (Group ${memEsc(c.group.name)})${nextTier ? ` · ซื้อเพิ่มอีก <b>${memMoney(toNext)}</b> เพื่อเลื่อนเป็น <b>${nextTier.name}</b>` : ' · อยู่ระดับสูงสุดแล้ว'}`,
    `สั่งซื้อไปแล้ว <b>${lifeOrders.toLocaleString('th-TH')} ครั้ง</b> ยอดสะสม <b>${memMoney(lifeSpend)}</b> · ยอดเฉลี่ยต่อบิล <b>${memMoney(lifeAov)}</b>`,
    `สินค้าที่ซื้อบ่อยที่สุด <b>${memEsc(favorite)}</b> · ช่องทางหลัก <b>${memEsc(c.topChannel)}</b>`,
    `ซื้อล่าสุดเมื่อ <b>${memDateText(c.last)}</b>${isFinite(days) ? ` (${days.toLocaleString('th-TH')} วันก่อนวันที่ล่าสุดในข้อมูล)` : ''}` +
      (det.next ? ` → ปกติซื้อทุก ~${Math.round(det.avgGap).toLocaleString('th-TH')} วัน คาดว่าจะซื้ออีกครั้งประมาณ <b>${memDateText(det.next)}</b>${nextPast ? ' <span style="color:#b45309;">(เลยกำหนดแล้ว ควรติดตาม)</span>' : ''}` : ' · ซื้อครั้งเดียว ยังคาดการณ์รอบซื้อถัดไปไม่ได้')
  ];

  container.innerHTML = `
    <div class="mem-pf-top">
      <button type="button" class="mem-pf-back" onclick="memCloseCustomer()"><i class="fas fa-arrow-left"></i> ย้อนกลับไปหน้ารายชื่อสมาชิก</button>
      <div class="mem-crumb" style="margin:0;">${memCrumbHome()}<a onclick="memCloseCustomer()">Membership</a> / <b>${memEsc(c.name)}</b></div>
    </div>

    <div class="mem-pf-head" style="${memTierVars(tier)}">
      <div class="mem-pf-avatar"><i class="fas ${tier.icon}"></i></div>
      <div style="min-width:0;">
        <h2>${memEsc(c.name)}</h2>
        <div class="mem-pf-tags">
          <span class="mem-tier-pill"><i class="fas ${tier.icon}"></i>${tier.name}</span>
          <span class="mem-group-tag${c.group.id === 'kides' ? ' kides' : ''}">Group ${memEsc(c.group.name)}</span>
          <span class="mem-cust-phone">Segment 1</span>${memSegPill(segment1)}<span class="mem-cust-phone">Segment 2</span>${memSegPill(segment2)}
        </div>
        <div class="mem-cust-phone" style="margin-top:6px;"><i class="fas fa-phone"></i> ${memEsc(memMaskPhone(c.phone))}</div>
      </div>
    </div>

    <div class="mem-pf-summary"><b><i class="fas fa-lightbulb" style="color:#d95f1d;"></i> สรุปลูกค้า</b>${summary.map(t => `<div>${t}</div>`).join('')}</div>

    <div class="mem-panel mem-pf-note">
      <div class="mem-panel-title">Note</div>
      <p class="mem-panel-sub">${note && note.updatedBy ? `ติดต่อล่าสุด <b>${memEsc(note.updatedBy)}</b> · บันทึกล่าสุด ${memEsc(memNoteDateText(note.updatedAt))}` : 'ยังไม่มี Note'}</p>
      <textarea id="mem-pf-note" maxlength="5000" placeholder="${memState.notes === null ? 'กำลังโหลด...' : 'พิมพ์บันทึกการติดต่อ Member...'}" ${memState.notes === null ? 'disabled' : ''}>${memEsc(note ? note.note : '')}</textarea>
      <div style="text-align:right; margin-top:10px;"><button type="button" class="mem-pf-save" onclick="memSaveProfileNote(this.dataset.id)" data-id="${memEsc(c.id)}" ${memState.notes === null ? 'disabled' : ''}><i class="fas fa-floppy-disk"></i> บันทึก Note</button></div>
    </div>

    <div class="mem-pf-kpis">
      ${kpi('ยอดซื้อสะสมทั้งหมด', memMoney(lifeSpend), 'fa-sack-dollar', '#d95f1d', '#fff3ea', `${yearsAsc.length} ปีที่มียอดซื้อ`)}
      ${kpi('ยอดซื้อ 12 เดือน', memMoney(roll.spend), 'fa-calendar-check', tier.fg, tier.soft, nextTier ? `อีก ${memMoney(toNext)} → ${nextTier.name}` : 'ระดับสูงสุด')}
      ${kpi('จำนวนออเดอร์', lifeOrders.toLocaleString('th-TH'), 'fa-receipt', '#f59e0b', '#fffbeb', `12 เดือน: ${roll.orders.toLocaleString('th-TH')} ออเดอร์`)}
      ${kpi('ยอดเฉลี่ยต่อบิล', memMoney(lifeAov), 'fa-cart-shopping', '#10b981', '#ecfdf5', '')}
      ${kpi('ซื้อครั้งแรก', memDateText(c.first), 'fa-calendar', '#6366f1', '#eef2ff', '')}
      ${kpi('ซื้อล่าสุด', memDateText(c.last), 'fa-calendar-days', '#8b5cf6', '#f5f3ff', isFinite(days) ? `${days.toLocaleString('th-TH')} วันที่แล้ว` : '')}
      ${kpi('คาดว่าจะซื้อครั้งถัดไป', det.next ? memDateText(det.next) : '-', 'fa-chart-line', '#0ea5e9', '#f0f9ff', det.avgGap ? `รอบซื้อเฉลี่ย ~${Math.round(det.avgGap).toLocaleString('th-TH')} วัน` : 'ข้อมูลไม่พอคาดการณ์')}
      ${kpi('ช่องทางหลัก', memEsc(c.topChannel), 'fa-store', '#0369a1', '#e0f2fe', '')}
    </div>

    <div class="mem-panels">
      <div class="mem-panel">
        <div class="mem-panel-title">ระดับสมาชิกรายปี</div>
        <p class="mem-panel-sub">แถวบนสุด = Rolling 12 เดือนที่ใช้จัด Tier จริง แถวอื่นไว้เทียบยอดรายปี ตามเกณฑ์ ${memEsc(c.group.name)}</p>
        <div class="mem-table-wrap"><table class="mem-table mem-pf-table">
          <thead><tr><th>ช่วง</th><th class="num">ออเดอร์</th><th class="num">ยอดซื้อสะสม</th><th>ระดับ</th></tr></thead>
          <tbody><tr${ytdYear === null ? ' class="cur"' : ''}><td><b>Rolling 12 เดือน</b><br><small>${full.tierText}</small></td><td class="num">${roll.orders.toLocaleString('th-TH')}</td><td class="num"><b>${memMoney(roll.spend)}</b></td><td><span class="mem-tier-pill" style="${memTierVars(tier)}">${tier.name}</span></td></tr>${yearRows}</tbody>
        </table></div>
      </div>
      <div class="mem-panel">
        <div class="mem-panel-title">สินค้าและช่องทาง</div>
        <p class="mem-panel-sub">สิ่งที่ลูกค้าซื้อและช่องทางที่ใช้</p>
        ${row('fa-box', 'สินค้าแรกที่ซื้อ', det.firstOrder ? det.firstOrder.items.join(', ') : '')}
        ${row('fa-star', 'สินค้าที่ซื้อบ่อยที่สุด', favorite)}
        ${row('fa-basket-shopping', 'สินค้าล่าสุด', det.lastOrder ? det.lastOrder.items.join(', ') : '')}
        ${row('fa-right-to-bracket', 'ช่องทางแรก', det.firstOrder ? det.firstOrder.channel : '')}
        ${row('fa-right-from-bracket', 'ช่องทางล่าสุด', det.lastOrder ? det.lastOrder.channel : '')}
        ${row('fa-user-tie', 'แอดมินล่าสุด', det.lastOrder ? det.lastOrder.admin : '')}
        ${row('fa-hourglass-half', 'สินค้าใกล้หมด (ถึงรอบเติม)', refillText)}
        ${det.topProducts.length ? `<div class="mem-pf-prod-head">สินค้าที่ซื้อบ่อย (นับจากรายการในออเดอร์)</div>
          ${det.topProducts.map(p => `<div class="mem-pf-prod"><span title="${memEsc(p.name)}">${memEsc(p.name)}</span><div class="bar"><i style="width:${(p.count / det.topProducts[0].count) * 100}%"></i></div><b>${p.count.toLocaleString('th-TH')}</b></div>`).join('')}` : ''}
      </div>
    </div>

    <div class="mem-table-card">
      <div class="mem-toolbar"><div class="mem-toolbar-left"><div class="mem-panel-title">ประวัติการสั่งซื้อ</div>
        <span style="font-size:12px; color:#64748b; margin-left:12px;">${det.orders.length.toLocaleString('th-TH')} ออเดอร์ · ใหม่สุดอยู่บน</span></div></div>
      <div class="mem-table-wrap"><table class="mem-table">
        <thead><tr><th>วันที่</th><th>เลขออเดอร์</th><th>สินค้า</th><th>ช่องทาง</th><th>แอดมิน</th><th class="num">ยอด</th></tr></thead>
        <tbody>${histRows || '<tr><td colspan="6"><div class="mem-empty">ไม่มีออเดอร์</div></td></tr>'}</tbody>
      </table></div>
      ${det.orders.length > MEMBERSHIP_HISTORY_SIZE ? `<div class="mem-pager"><span>แสดง ${shown.length.toLocaleString('th-TH')} จาก ${det.orders.length.toLocaleString('th-TH')} ออเดอร์</span>
        <div class="mem-pager-btns"><button type="button" onclick="memToggleHistory()">${memState.historyAll ? '<i class="fas fa-chevron-up"></i> แสดงเฉพาะล่าสุด' : '<i class="fas fa-chevron-down"></i> แสดงทั้งหมด'}</button></div></div>` : ''}
    </div>
    <p class="mem-note"><i class="fas fa-circle-info"></i><span>คำนวณจากออเดอร์ของลูกค้าคนนี้ในข้อมูลหลักที่นำเข้า (นับเฉพาะยอดขาย) · Segment และจำนวนวันนับเทียบกับวันที่ล่าสุดในข้อมูล (${memDateText(full.latest)}) · วันซื้อครั้งถัดไปคาดจากรอบการซื้อเฉลี่ยของลูกค้าเอง · เบอร์โทรแสดงแบบปิดบางส่วน</span></p>
  `;
}

// Export (EXPORT DATA ตอนอยู่หน้านี้): รายชื่อสมาชิกทั้งหมดตามตัวกรอง/ค้นหาที่เลือกอยู่ ไม่ใช่แค่หน้าที่แสดง
function getMembershipExportRows() {
  const full = buildMembershipData();
  return memFilteredMembers().map(m => Object.assign({
    'Member': m.name,
    'เบอร์โทร': m.phone,
    'Tier (Rolling 12 เดือน)': m.tier.name,
    'Group': m.group.name,
    'ยอดซื้อ 12 เดือน': Math.round(m.tierSpend * 100) / 100,
    'ช่วงที่ดู': full.label + ' (' + full.rangeText + ')',
    'ยอดซื้อในช่วงที่ดู': Math.round(m.spend * 100) / 100,
    'ออเดอร์': m.orders,
    'ยอดต่อบิล': Math.round(m.aov * 100) / 100,
    'ซื้อครั้งแรก': memDateText(m.first),
    'ซื้อล่าสุด': memDateText(m.last),
    'Segment 1': m.seg1,
    'Segment 2': m.seg2,
    'สินค้าใกล้หมด': m.refill.join(', '),
    'ช่องทางล่าสุด': m.lastChannel || '-',
    'แอดมินล่าสุด': m.lastAdmin || '-',
    'ผู้ดูแล': memAssignmentOf(m.id) ? memAssignmentOf(m.id).adminName : '',
    'ระดับถัดไป': m.next ? m.next.name : '-',
    'ยอดที่ต้องซื้อเพิ่ม': m.next ? Math.round(m.toNext * 100) / 100 : 0,
    'สถานะ': memStatusOf(m.id),
    'Note': memNoteOf(m.id) ? memNoteOf(m.id).note : '',
    'ติดต่อล่าสุด': memNoteOf(m.id) ? memNoteOf(m.id).updatedBy : ''
  }, full.showYtdTier ? { 'Tier (YTD)': m.ytdTier.name } : {}));
}

// ===== ลิงก์กลับ Dashboard (เฉพาะ Role ที่มีหน้า Dashboard) =====
function memCrumbHome() {
  if (memStandalone() && !memCan('dashboard')) return '';
  return `<a ${memStandalone() ? 'href="/dashboard.html"' : 'onclick="switchTab(\'overview\')"'}>CRM Dashboard</a> / `;
}

// ===== สถานะ (เลือกจากรายการที่ตั้งไว้ใน Settings) =====
const memStatusOf = (id) => { const n = memNoteOf(id); return n && n.statuses ? String(n.statuses).split('|').filter(Boolean)[0] || '' : ''; };
function memStatusSelect(id) {
  const loading = memState.notes === null;
  const cur = memStatusOf(id);
  const options = (memState.statusOptions || []).slice();
  if (cur && options.indexOf(cur) === -1) options.unshift(cur); // สถานะที่ถูกลบออกจากรายการแล้ว ยังแสดงค่าเดิม
  return `<select class="mem-status-select${cur ? ' set' : ''}" data-id="${memEsc(id)}" ${loading ? 'disabled' : ''} aria-label="สถานะของ Member"
    onclick="event.stopPropagation()" onkeydown="event.stopPropagation()" onchange="memSaveNote(this.dataset.id, undefined, this, this.value)">
    <option value="">${loading ? 'กำลังโหลด...' : '- เลือกสถานะ -'}</option>
    ${options.map(o => `<option value="${memEsc(o)}"${o === cur ? ' selected' : ''}>${memEsc(o)}</option>`).join('')}</select>`;
}

// ===== ผู้ดูแล (Assign) =====
const memAssignmentOf = (id) => (memState.assignments && memState.assignments[id]) || null;
// ผู้ดูแลจริง = แอดมินที่มอบหมายไว้ ถ้าไม่มี = แอดมินของออเดอร์ล่าสุด
const memOwnerOf = (m) => { const a = memAssignmentOf(m.id); return a ? a.adminName : (m.lastAdmin || ''); };
function memOwnerHtml(m) {
  const a = memAssignmentOf(m.id);
  if (!a) return `${memEsc(m.lastAdmin || '-')}<small>ตามออเดอร์</small>`;
  return `<span class="moved" title="มอบหมายโดย ${memEsc(a.assignedBy)} ${memEsc(memNoteDateText(a.assignedAt))}">${memEsc(a.adminName)}</span><small>มอบหมายแล้ว</small>`;
}
// รายชื่อแอดมินที่เลือกได้: รายชื่อ Admin ใน Settings + แอดมินที่พบในข้อมูล + ที่เคยมอบหมายไว้
function memAdminNames() {
  const names = new Set();
  const cfg = window.AppData && window.AppData.config && window.AppData.config.Admin;
  (Array.isArray(cfg) ? cfg : []).forEach(a => { if (a && a.name) names.add(String(a.name).trim()); });
  const base = memCache.base;
  if (base) base.customers.forEach(c => { if (c.lastAdmin) names.add(c.lastAdmin); });
  Object.values(memState.assignments || {}).forEach(a => { if (a.adminName) names.add(a.adminName); });
  names.delete(''); names.delete('Unknown');
  return Array.from(names).sort((a, b) => a.localeCompare(b, 'th'));
}
function memOwnerSelect() {
  const opt = (v, label) => `<option value="${memEsc(v)}"${memState.owner === v ? ' selected' : ''}>${memEsc(label)}</option>`;
  return `<select class="mem-select" onchange="memSetOwner(this.value)" aria-label="กรองผู้ดูแล">
    ${opt('all', 'ผู้ดูแล: ทั้งหมด')}${opt('__assigned', 'ผู้ดูแล: มอบหมายแล้ว')}${opt('__none', 'ผู้ดูแล: ตามออเดอร์')}
    ${memAdminNames().map(n => opt(n, 'ผู้ดูแล: ' + n)).join('')}</select>`;
}
function memToggleSelect(id, on) {
  if (on) memState.selected.add(id); else memState.selected.delete(id);
  memRenderTable();
}
function memTogglePage(on) {
  const list = memFilteredMembers();
  const start = (memState.page - 1) * MEMBERSHIP_PAGE_SIZE;
  list.slice(start, start + MEMBERSHIP_PAGE_SIZE).forEach(m => { if (on) memState.selected.add(m.id); else memState.selected.delete(m.id); });
  memRenderTable();
}
function memSelectAllFiltered() { memFilteredMembers().forEach(m => memState.selected.add(m.id)); memRenderTable(); }
function memClearSelection() { memState.selected.clear(); memRenderTable(); }
// แถบมอบหมายทีละหลายคน (แสดงเมื่อติ๊กเลือกลูกค้าแล้ว)
function memRenderBulk(list) {
  const box = document.getElementById('mem-bulk');
  if (!box) return;
  const n = memState.selected.size;
  if (!memCanAssign() || !n) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="mem-bulk"><span>เลือกไว้ <b>${n.toLocaleString('th-TH')}</b> คน</span>
    ${list.length > n ? `<button type="button" class="mem-btn light" onclick="memSelectAllFiltered()">เลือกทั้งหมดตามตัวกรอง (${list.length.toLocaleString('th-TH')} คน)</button>` : ''}
    <span>ย้ายให้</span>
    <select class="mem-select" id="mem-assign-to" aria-label="แอดมินที่จะดูแล"><option value="">- เลือกแอดมิน -</option>${memAdminNames().map(a => `<option value="${memEsc(a)}">${memEsc(a)}</option>`).join('')}</select>
    <button type="button" class="mem-btn" onclick="memAssignSelected(document.getElementById('mem-assign-to').value)">มอบหมาย</button>
    <button type="button" class="mem-btn light" onclick="memAssignSelected('')" title="ยกเลิกการมอบหมาย - กลับไปให้แอดมินตามออเดอร์ดูแล">คืนให้แอดมินตามออเดอร์</button>
    <button type="button" class="mem-btn light" onclick="memClearSelection()">ล้างที่เลือก</button></div>`;
}
function memAssignSelected(adminName) {
  const keys = Array.from(memState.selected);
  if (!keys.length) return;
  if (adminName === undefined || adminName === null) return;
  if (adminName === '' && !keys.some(k => memAssignmentOf(k))) { memToast('ลูกค้าที่เลือกยังไม่ได้มอบหมายให้ใคร', 'error'); return; }
  if (adminName !== '' && !String(adminName).trim()) { memToast('กรุณาเลือกแอดมิน', 'error'); return; }
  const msg = adminName ? `ย้ายลูกค้า ${keys.length.toLocaleString('th-TH')} คน ให้ ${adminName} ดูแล?\n${adminName} จะเห็นลูกค้าและประวัติทั้งหมด แอดมินเดิมจะไม่เห็นลูกค้าเหล่านี้แล้ว`
    : `คืนลูกค้า ${keys.length.toLocaleString('th-TH')} คน ให้แอดมินตามออเดอร์ดูแล?`;
  if (!window.confirm(msg)) return;
  fetch('/api/notes?resource=assign', {
    method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keys, adminName })
  }).then(res => res.json().catch(() => ({})).then(data => {
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  })).then(data => {
    memState.assignments = data.assignments || {};
    memState.selected.clear();
    memToast(adminName ? `มอบหมาย ${data.count.toLocaleString('th-TH')} คน ให้ ${adminName} แล้ว` : `คืนลูกค้า ${data.count.toLocaleString('th-TH')} คน แล้ว`, 'success');
    renderMembership();
  }).catch(err => memToast('มอบหมายไม่สำเร็จ: ' + err.message, 'error'));
}

// ===== ชีต Google "Membership" (lib/membershipSheet.js) =====
// ลูกค้าทุกคนในข้อมูล (ไม่ขึ้นกับช่วง/ตัวกรองที่เลือกอยู่): ยอด/ออเดอร์/ยอดต่อบิล/Tier ของ Rolling 12 เดือน
// - สถานะ/Note/ติดต่อล่าสุด เซิร์ฟเวอร์ใส่เองจากที่บันทึกไว้
function memSheetContext() {
  buildMembershipData();
  const base = memCache.base;
  const now = new Date();
  const latest = base.latest || { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  return { base, latest, rollWin: memRollingWindow(latest), ytdWin: { from: { y: latest.y, m: 1, d: 1 }, to: latest } };
}
function memSheetMember(c, ctx) {
  const roll = memSumWindow(c, ctx.rollWin), ytd = memSumWindow(c, ctx.ytdWin);
  const tier = memTierOf(roll.spend, c.group);
  const tierIdx = MEMBERSHIP_TIERS.indexOf(tier);
  const next = tierIdx > 0 ? MEMBERSHIP_TIERS[tierIdx - 1] : null;
  const toNext = next ? Math.max(0, c.group.mins[next.id] - roll.spend) : 0;
  const seg = memSegmentsOf(c, ctx.latest);
  return {
    // ใช้เรียงลำดับความสำคัญ (memPriorityCompare)
    id: c.id, tier, next, toNext, seg2: seg.segment2, spend: roll.spend,
    row: {
      customerKey: c.id, member: c.name, phone: c.phone, tier: tier.name, group: c.group.name, ytdYear: ctx.latest.y,
      spend: roll.spend, spendYtd: ytd.spend, ytdTier: ytd.spend > 0 ? memTierOf(ytd.spend, c.group).name : '-',
      orders: roll.orders, aov: roll.orders ? roll.spend / roll.orders : 0, last: memDateText(c.last),
      seg1: seg.segment1, seg2: seg.segment2, refill: seg.refill.join(', '),
      lastChannel: c.lastChannel === '-' ? '' : c.lastChannel, lastAdmin: c.lastAdmin,
      next: next ? 'อีก ' + Math.round(toNext).toLocaleString('th-TH') + ' บาท → ' + next.name : 'ระดับสูงสุด'
    }
  };
}
function memSheetRowOf(id) {
  const ctx = memSheetContext();
  const c = ctx.base.byId.get(id);
  return c ? memSheetMember(c, ctx).row : null;
}
// ลูกค้าทุกคน เรียงตามลำดับความสำคัญเหมือนหน้ารายชื่อ
function memSheetAllRows() {
  const ctx = memSheetContext();
  return ctx.base.customers.map(c => memSheetMember(c, ctx)).sort(memPriorityCompare).map(x => x.row);
}
const MEMBERSHIP_SHEET_CHUNK = 3000;
// เปลี่ยนเลขนี้เมื่อคอลัมน์/วิธีคำนวณในชีตเปลี่ยน -> ชีตเขียนใหม่ทั้งหมดอัตโนมัติ
const MEMBERSHIP_SHEET_VERSION = 'v1';
// เขียนชีตทั้งหมด: opts.auto = อัปเดตเองเบื้องหลัง (ไม่แจ้งเมื่อสำเร็จ), opts.fingerprint = ข้อมูลชุดที่ใช้เขียน
// -> 'ok' | 'busy' (มีคนอื่นกำลังอัปเดตอยู่) | 'none' | 'error'
async function memSyncSheet(opts) {
  opts = opts || {};
  const btn = document.getElementById('mem-sheet-btn');
  const rows = memSheetAllRows();
  if (!rows.length) { if (!opts.auto) memToast('ยังไม่มีข้อมูลลูกค้า', 'error'); return 'error'; }
  const fingerprint = opts.fingerprint || memSheetFingerprint();
  const label = '<i class="fas fa-table"></i> อัปเดตชีต Membership';
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> กำลังอัปเดตชีต...'; }
  memSheetSync.running = true;
  try {
    for (let i = 0; i < rows.length; i += MEMBERSHIP_SHEET_CHUNK) {
      const done = i + MEMBERSHIP_SHEET_CHUNK >= rows.length;
      const res = await fetch('/api/notes?resource=sheet', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: i === 0 ? 'replace' : 'append', rows: rows.slice(i, i + MEMBERSHIP_SHEET_CHUNK), done, fingerprint })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      const sheet = data.sheet || {};
      if (sheet.status === 'busy') { if (!opts.auto) memToast('กำลังอัปเดตชีต Membership อยู่แล้ว กรุณารอสักครู่', 'info'); return 'busy'; }
      if (sheet.status === 'none') {
        if (!opts.auto) memToast('ยังไม่ได้เชื่อมลิงก์ Google Sheet ของ CRM (Settings > Import Data) จึงยังเขียนชีต Membership ไม่ได้', 'error');
        return 'none';
      }
      if (sheet.status !== 'ok') throw new Error(sheet.error || 'เขียนชีตไม่สำเร็จ');
    }
    memSheetSync.fingerprint = fingerprint;
    if (!opts.auto) memToast('อัปเดตชีต Membership แล้ว (ลูกค้า ' + rows.length.toLocaleString('th-TH') + ' คน)', 'success');
    return 'ok';
  } catch (err) {
    memToast('อัปเดตชีต Membership ไม่สำเร็จ: ' + err.message, 'error');
    return 'error';
  } finally {
    memSheetSync.running = false;
    if (btn) { btn.disabled = false; btn.innerHTML = label; }
  }
}

// ===== ชีต Membership อัปเดตเอง =====
// ทุกครั้งที่ข้อมูลหลัก (Raw Data) โหลด/เปลี่ยน (dashboard.html applyFilters) ผู้ที่เห็นข้อมูลทั้งหมด (สิทธิ์ MEMBERSHIP เต็ม
// และไม่ใช่ Sales Admin ซึ่งเห็นเฉพาะลูกค้าของตัวเอง) จะเขียนลูกค้าทุกคนลงชีตให้เอง เมื่อข้อมูลต่างจากที่เขียนไว้ล่าสุด
// (เซิร์ฟเวอร์จำ fingerprint และให้อัปเดตได้ทีละคน) - Note/สถานะ อัปเดตเฉพาะแถวของลูกค้าคนนั้นทันทีที่บันทึก
const memSheetSync = { timer: null, running: false, fingerprint: '', failed: '' };
function memSheetCanSync() {
  const u = window.currentUser;
  return !!u && u.membershipLevel === 'full' && u.role !== 'Sales Admin';
}
function memSheetFingerprint() {
  const rows = window.rawData || (typeof rawData !== 'undefined' ? rawData : []);
  const ctx = memSheetContext();
  let total = 0;
  rows.forEach(r => { total += getRowRevenueOrZero(r); });
  const l = ctx.base.latest;
  return [MEMBERSHIP_SHEET_VERSION, rows.length, ctx.base.customers.length, l ? l.y + '-' + l.m + '-' + l.d : '', Math.round(total)].join('|');
}
function memAutoSyncSheet() {
  if (!memSheetCanSync()) return;
  clearTimeout(memSheetSync.timer);
  memSheetSync.timer = setTimeout(async () => {
    try {
      const rows = window.rawData || (typeof rawData !== 'undefined' ? rawData : []);
      if (memSheetSync.running || !rows.length) return;
      const fp = memSheetFingerprint();
      if (fp === memSheetSync.fingerprint || fp === memSheetSync.failed) return;
      const res = await fetch('/api/notes?resource=sheet', { credentials: 'same-origin' });
      if (!res.ok) return;
      const state = await res.json();
      if (state.fingerprint === fp) { memSheetSync.fingerprint = fp; return; }
      if (state.busy) { memSheetSync.timer = setTimeout(memAutoSyncSheet, 60000); return; } // ลองใหม่ภายหลัง
      const result = await memSyncSheet({ auto: true, fingerprint: fp });
      if (result === 'error' || result === 'none') memSheetSync.failed = fp; // ไม่วนลองซ้ำกับข้อมูลชุดเดิม (กดปุ่มเองได้)
      if (result === 'busy') memSheetSync.timer = setTimeout(memAutoSyncSheet, 60000);
    } catch (e) { console.warn('[membership] auto sheet sync:', e); }
  }, 4000);
}

window.renderMembership = renderMembership;
window.memAutoSyncSheet = memAutoSyncSheet;
window.memSetOwner = memSetOwner; window.memToggleSelect = memToggleSelect; window.memTogglePage = memTogglePage;
window.memSelectAllFiltered = memSelectAllFiltered; window.memClearSelection = memClearSelection; window.memAssignSelected = memAssignSelected;
window.memSyncSheet = memSyncSheet;
window.getMembershipExportRows = getMembershipExportRows;
window.memToggleNextSort = memToggleNextSort; window.memSaveNote = memSaveNote; window.memSaveProfileNote = memSaveProfileNote;
window.memOpenCustomer = memOpenCustomer; window.memCloseCustomer = memCloseCustomer; window.memToggleHistory = memToggleHistory;
window.memSetTier = memSetTier; window.memShowTier = memShowTier; window.memSetSearch = memSetSearch; window.memSetSort = memSetSort; window.memSetPage = memSetPage; window.memSetGroup = memSetGroup; window.memSetYear = memSetYear; window.memSetPeriod = memSetPeriod; window.memSetSegment = memSetSegment;
