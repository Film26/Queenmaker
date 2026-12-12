// public/hide-text-icons.js
// ซ่อนไอคอน (Font Awesome) ที่อยู่ข้างข้อความ ทุกหน้า - เช่นเมนูด้านซ้าย ปุ่ม หัวข้อ ป้ายสถานะ/ระดับ
// ให้เหลือแต่ข้อความ (ลูกค้าขอ) ไอคอนส่วนใหญ่ถูกสร้างจาก JS ตอน render จึงตามซ่อนด้วย MutationObserver
// แทนการแก้ทีละจุดในโค้ดแต่ละหน้า - ไอคอนใหม่ที่เพิ่มทีหลังก็ถูกซ่อนเองด้วย
// ไม่ซ่อน:
// - ไอคอนที่อยู่ลำพัง ไม่มีข้อความข้างกัน (ปุ่มที่มีแต่ไอคอน, กล่องไอคอนบนการ์ด) ไม่งั้นปุ่ม/กล่องจะว่างเปล่า
// - ไอคอนที่มีหน้าที่ใช้งาน (KEEP): ลูกศร dropdown/เปลี่ยนหน้า ปุ่มปิด ไอคอนเรียงลำดับ ลูกศรขึ้น/ลงของตัวเลข
//   สวิตช์เปิด/ปิด และไอคอนกำลังโหลด
(function () {
  const KEEP = /\bfa-(caret-|chevron-|angle-|times\b|xmark\b|sort\b|sort-|arrow-up\b|arrow-down\b|toggle-|spin\b|spinner\b|circle-notch\b)/;
  const ICONS = 'i.fas, i.far, i.fab, i.fa, i.fa-solid, i.fa-regular, i.fa-brands';

  const style = document.createElement('style');
  style.textContent = '.qm-icon-hidden { display: none !important; }';
  document.head.appendChild(style);

  function apply(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll(ICONS).forEach(icon => {
      const hide = !KEEP.test(icon.className) && !!icon.parentElement && icon.parentElement.textContent.trim() !== '';
      icon.classList.toggle('qm-icon-hidden', hide);
    });
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; apply(document.body); });
  }

  function start() {
    apply(document.body);
    // characterData: ข้อความข้างไอคอนเปลี่ยนทีหลังได้ (เช่นปุ่มที่เติมข้อความตอนโหลดเสร็จ)
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
