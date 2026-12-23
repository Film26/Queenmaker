// public/customer-key.js
// The key that says which rows belong to the same customer - shared by the browser (dashboard.html
// getCustomerUniqueId, so the MEMBERSHIP list and notes use it) and the server (api/config/index.js, which
// sends a Sales Admin the customers a Manager/Super Admin assigned to them, lib/assignStore.js). Keeping one
// copy means both sides always agree on who a customer is.
// Works as a plain <script> (window.QMCustomerKey) and as a CommonJS module.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./admin-name'));
  else root.QMCustomerKey = factory(root.QMAdminName);
})(typeof self !== 'undefined' ? self : this, function (adminName) {
  // getRowValue: the browser passes its own cached one; same matching as admin-name.js rowValue
  function customerKey(row, getRowValue) {
    const read = getRowValue || adminName.rowValue;
    const phone = read(row, ['Phone', 'phone', 'เบอร์โทร', 'เบอร์']);
    const phoneDigits = phone ? phone.toString().replace(/\D/g, '') : '';
    const isPlaceholderPhone = !phoneDigits || phoneDigits.length < 9 || /^0+$/.test(phoneDigits) || phone.toString().trim().toLowerCase() === 'xxxxxxx';
    if (!isPlaceholderPhone) {
      // ตัดรหัสประเทศ 66 และเลข 0 นำหน้า เพื่อให้เบอร์เดียวกันที่พิมพ์ต่างรูปแบบ (0899866746 / 899866746 ที่ชีตตัดเลข 0 ทิ้ง / +66 89 986 6746)
      // ถูกนับเป็นลูกค้าคนเดียวกัน
      let national = phoneDigits;
      if (national.length >= 11 && national.indexOf('66') === 0) national = national.slice(2);
      return national.replace(/^0+/, '');
    }
    const addr = read(row, ['ที่อยู่ (ลูกค้า)', 'ที่อยู่', 'Address', 'address']);
    if (addr) return addr.toString().toLowerCase().replace(/[\s\r\n\t\-,\.\/\\_]+/g, '');
    const custId = read(row, ['Customer ID', 'รหัสลูกค้า']);
    if (custId) return custId.toString().trim();
    const name = read(row, ['CustomerName', 'ชื่อลูกค้า', 'ชื่อ']);
    if (name) return name.toString().toLowerCase().trim();
    return '';
  }
  return { customerKey };
});
