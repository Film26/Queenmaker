// public/Migration.js

function renderExecutive2(filteredData, rawData) {
  const container = document.getElementById('view-executive2');
  
  if (!filteredData || filteredData.length === 0) {
    container.innerHTML = '<div style="text-align:center; padding:50px; color:#999;">No data available. Please adjust filters or load data.</div>';
    return;
  }

  // Inject CSS if not exists to bypass browser cache issues for styles.css
  if (!document.getElementById('exec2-styles')) {
    const style = document.createElement('style');
    style.id = 'exec2-styles';
    style.innerHTML = `
      .exec2-cards { display: flex; flex-wrap: wrap; gap: 15px; margin-bottom: 30px; }
      .exec2-card {
        flex: 1; min-width: 200px; background: #fff; border-radius: 8px; padding: 15px;
        box-shadow: 0 4px 10px rgba(0,0,0,0.05); display: flex; align-items: center;
      }
      .exec2-card.vanguard { border-left: 4px solid #2684ff; }
      .exec2-card.migration { border-left: 4px solid #13ce66; }
      .exec2-card.retention { border-left: 4px solid #ff9900; }
      .exec2-card.cashcow { border-left: 4px solid #ff4949; }

      .exec2-card-dot {
        width: 18px; height: 18px; border-radius: 50%; margin-right: 15px; flex-shrink: 0;
        box-shadow: inset 0 2px 4px rgba(0,0,0,0.2), 0 2px 4px rgba(0,0,0,0.1);
      }
      .dot-vanguard { background: linear-gradient(135deg, #4ea3ff, #2684ff); }
      .dot-migration { background: linear-gradient(135deg, #42e88a, #13ce66); }
      .dot-retention { background: linear-gradient(135deg, #ffb732, #ff9900); }
      .dot-cashcow { background: linear-gradient(135deg, #ff7272, #ff4949); }

      .exec2-card-text { display: flex; flex-direction: column; }
      .exec2-card-title { font-weight: 700; font-size: 14px; color: #333; }
      .exec2-card-sub { font-size: 11px; color: #888; margin-top: 4px; }

      .exec2-table-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
      .exec2-table-header h3 { margin: 0; font-size: 16px; color: #222; }
      .month-label { font-size: 14px; font-weight: 700; color: #1e293b; }
      .exec2-definitions {
        font-size: 11.5px; color: #6b7280; line-height: 1.6; margin-bottom: 15px;
        background: #fafafa; border: 1px solid #f0f0f0; border-radius: 8px; padding: 8px 14px;
      }
      .exec2-definitions b { color: #444; }

      .exec2-table-wrapper {
        background: #fff; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.03); overflow-x: auto;
      }
      .exec2-table {
        width: 100%; border-collapse: collapse; font-family: 'Bai Jamjuree', sans-serif;
      }
      .exec2-table th, .exec2-table td { padding: 15px 20px; text-align: left; border-bottom: 1px solid #f2f2f2; }
      .exec2-table th { color: #777; font-weight: 600; font-size: 13px; background: #fff; white-space: nowrap; }
      .exec2-table td { color: #333; font-size: 14px; font-weight: 500; }
      .exec2-table tr:hover td { background-color: #fafafa; }
      .exec2-table tr:last-child td { border-bottom: none; }

      .exec2-badge {
        display: inline-flex; align-items: center; padding: 6px 12px;
        border-radius: 20px; font-size: 12px; font-weight: 700; border: 1px solid transparent;
      }
      .badge-vanguard { color: #2684ff; background: #ebf3ff; border-color: #b3d4ff; }
      .badge-migration { color: #13ce66; background: #e7fbf0; border-color: #a3f3c9; }
      .badge-retention { color: #ff9900; background: #fff8eb; border-color: #ffd699; }
      .badge-cashcow { color: #ff4949; background: #ffebeb; border-color: #ffb3b3; }
      .badge-dot { width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; box-shadow: inset 0 1px 2px rgba(0,0,0,0.1); }
    `;
    document.head.appendChild(style);
  }

  // Helper to parse date from string
  const parseD = (dateStr) => {
    if (!dateStr) return null;
    if (window.parseDate) {
      const parsed = window.parseDate(dateStr);
      if (parsed) {
        return { y: parsed.y, m: parsed.m, d: parsed.d, val: parsed.y * 10000 + parsed.m * 100 + parsed.d };
      }
    }
    const parts = dateStr.split(' ')[0].split('/');
    if (parts.length < 3) return null;
    let y = parseInt(parts[2]);
    let m = parseInt(parts[1]);
    let d = parseInt(parts[0]);
    if (y < 2000) y += 2000;
    return { y, m, d, val: y * 10000 + m * 100 + d };
  };

  function getExec2Group(row) {
    return window.getNormalizedSubChannel ? window.getNormalizedSubChannel(row) : 'Other';
  }

  // Determine SubChannel first purchase dates globally (using ALL raw data)
  if (!window.scFirstPurchase) {
    window.scFirstPurchase = {};
    if (rawData && rawData.length > 0) {
      rawData.forEach(row => {
        if (window.isSaleOrder && !window.isSaleOrder(row)) return;
        const getVal = window.getRowValue || ((r, keys) => r[keys[0]]);
        const id = window.getCustomerUniqueId ? window.getCustomerUniqueId(row) : getVal(row, ['Customer ID', 'รหัสลูกค้า', 'Phone', 'phone']);
        const sc = getExec2Group(row);
        const dateStr = window.getRowDateStr(row);
        if (!id || !dateStr) return;
        const d = parseD(dateStr);
        if (!d) return;
        const key = id + '_' + sc;
        if (!window.scFirstPurchase[key] || d.val < window.scFirstPurchase[key]) {
          window.scFirstPurchase[key] = d.val;
        }
      });
    }
  }
  const scFirstPurchase = window.scFirstPurchase;

  // ---- Scope data to the month actually in effect ----
  // filteredData (from dashboard.html) is NOT month-filtered - the top Month filter is only ever
  // applied by the Overview tab. Executive2 needs to scope itself so that (a) picking a Month in the
  // filter bar actually changes this table, and (b) with Month = "All" it shows the latest available
  // month as a meaningful snapshot instead of a whole-year sum (percentages skew badly over a full year).
  const rowMonthStr = (row) => {
    const getVal = window.getRowValue || ((r, keys) => r[keys[0]]);
    const dateStr = window.getRowDateStr(row);
    const d = parseD(dateStr);
    return d ? `${d.y}-${String(d.m).padStart(2, '0')}` : '';
  };

  let resolvedMonth = (window.filters && window.filters.Month !== 'All') ? window.filters.Month : '';
  if (!resolvedMonth) {
    filteredData.forEach(row => {
      const ms = rowMonthStr(row);
      if (ms && ms > resolvedMonth) resolvedMonth = ms;
    });
  }
  const scopedData = resolvedMonth ? filteredData.filter(row => rowMonthStr(row) === resolvedMonth) : filteredData;

  // Aggregate data by SubChannel for the resolved month
  const agg = {};

  scopedData.forEach(row => {
    let sc = getExec2Group(row);

    if (!agg[sc]) {
      agg[sc] = { 
        rows: [], 
        revenue: 0, 
        orders: 0, 
        uniqueBuyers: new Set(), 
        retainedBuyers: new Set(), 
        newGlobalBuyers: new Set(), 
        newToSubBuyers: new Set() 
      };
    }
    
    const getVal = window.getRowValue || ((r, keys) => r[keys[0]]);
    const id = window.getCustomerUniqueId ? window.getCustomerUniqueId(row) : getVal(row, ['Customer ID', 'รหัสลูกค้า', 'Phone', 'phone']);
    const dateStr = window.getRowDateStr(row);

    if (!dateStr) return;
    const d = parseD(dateStr);
    if (!d) return;

    // ยอดขาย/ออเดอร์ต่อ Sub Channel คำนวณผ่าน Calculation Layer กลาง (window.calculateMetrics) หลังวนครบทุกแถว -
    // เดิมหน้านี้ใช้รายชื่อคอลัมน์ยอดขายคนละชุดกับหน้า Overview (ไม่มี 'ราคาขาย' นำหน้า) และตัดแถวที่ไม่มีตัวตนลูกค้าออก
    // ทำให้ยอดรวมไม่ตรงกับหน้าอื่น ตอนนี้ใช้คอลัมน์/สูตรเดียวกันทั้งระบบ
    agg[sc].rows.push(row);
    if (!id) return;
    agg[sc].uniqueBuyers.add(id);

    // Global New vs Retained
    if (globalFirstPurchase && globalFirstPurchase[id]) {
      const firstDate = globalFirstPurchase[id];
      // Compare dates strictly
      if (firstDate.val < d.val) {
        agg[sc].retainedBuyers.add(id);
      } else {
        // Must be the first purchase
        agg[sc].newGlobalBuyers.add(id);
      }
    }

    // New-to-Sub (Migration) logic
    const key = id + '_' + sc;
    if (scFirstPurchase[key]) {
      if (scFirstPurchase[key] === d.val) {
        // This is their very first purchase on THIS subchannel
        // If they are not globally new, they are migrating to this subchannel!
        if (!agg[sc].newGlobalBuyers.has(id)) {
          agg[sc].newToSubBuyers.add(id);
        }
      }
    }
  });

  // Category thresholds (percent) - editable per organization on Settings > Migration
  const rules = typeof window.getMigrationRules === 'function'
    ? window.getMigrationRules()
    : { vanguardNewMin: 70, migrationInflowMin: 70, migrationExistingMin: 80, retentionInflowMin: 30 };

  // Convert to array and calculate metrics
  const results = Object.keys(agg).map(sc => {
    const data = agg[sc];
    const M = window.calculateMetrics(data.rows);
    data.revenue = M.totalSales;
    data.orders = M.totalOrders;
    const buyers = data.uniqueBuyers.size;
    const newCust = data.newGlobalBuyers.size;
    const newToSub = data.newToSubBuyers.size;
    
    const pctNew = buyers === 0 ? 0 : (newCust / buyers) * 100;
    const pctMig = buyers === 0 ? 0 : (newToSub / buyers) * 100;
    
    // Categorization Logic
    let category = '';
    let categoryClass = '';
    let dotClass = '';
    
    const totalNewAndMig = pctNew + pctMig;
    // share of the incoming buyers (new + migrated in) who are existing customers
    const pctExistingOfInflow = totalNewAndMig === 0 ? 0 : (pctMig / totalNewAndMig) * 100;

    if (pctNew > rules.vanguardNewMin) {
      category = 'Vanguard';
      categoryClass = 'badge-vanguard';
      dotClass = 'dot-vanguard';
    } else if (totalNewAndMig > rules.migrationInflowMin && pctExistingOfInflow >= rules.migrationExistingMin) {
      category = 'Migration Hub';
      categoryClass = 'badge-migration';
      dotClass = 'dot-migration';
    } else if (totalNewAndMig < rules.retentionInflowMin) {
      category = 'Cash Cow';
      categoryClass = 'badge-cashcow';
      dotClass = 'dot-cashcow';
    } else {
      category = 'Retention Hub';
      categoryClass = 'badge-retention';
      dotClass = 'dot-retention';
    }

    return {
      subChannel: sc,
      revenue: data.revenue,
      buyers: buyers,
      newCust: newCust,
      newToSub: newToSub,
      pctMig: pctMig,
      pctNew: pctNew,
      category: category,
      categoryClass: categoryClass,
      dotClass: dotClass
    };
  });

  // Drop sub-channels with no real purchases (e.g. placeholder rows with 0 revenue/buyers)
  const realResults = results.filter(r => r.revenue > 0 && r.buyers > 0);

  // Sort alphabetically by sub-channel name so the same row lands in the same place when you
  // flip between months, instead of jumping around with a revenue-descending sort.
  realResults.sort((a, b) => a.subChannel.localeCompare(b.subChannel));

  // Formatting helpers
  const fmtNum = (num) => (Number(num) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
  const fmtPct = (num) => (Number(num) || 0).toFixed(0) + '%';

  const currentMonthLabel = resolvedMonth || 'No data';

  let html = `
    <div class="exec2-cards">
      <div class="exec2-card vanguard">
        <div class="exec2-card-dot dot-vanguard"></div>
        <div class="exec2-card-text">
          <span class="exec2-card-title">Vanguard (ทัพหน้า)</span>
          <span class="exec2-card-sub">หาคนใหม่เก่งมาก &middot; ยิงแอดหาคนใหม่ (Pure New) แล้วได้ผลดีเยี่ยม<br>% New &gt; ${rules.vanguardNewMin}%</span>
        </div>
      </div>
      <div class="exec2-card migration">
        <div class="exec2-card-dot dot-migration"></div>
        <div class="exec2-card-text">
          <span class="exec2-card-title">Migration Hub (จุดรับแขกเก่า)</span>
          <span class="exec2-card-sub">ลูกค้าเก่าจากเพจอื่น "ไหล" มาลองซื้อที่เพจนี้เยอะ<br>% New + % Migration &gt; ${rules.migrationInflowMin}% และเป็นลูกค้าเดิม ≥ ${rules.migrationExistingMin}%</span>
        </div>
      </div>
      <div class="exec2-card retention">
        <div class="exec2-card-dot dot-retention"></div>
        <div class="exec2-card-text">
          <span class="exec2-card-title">Retention Hub (ถังเก็บลูกค้า)</span>
          <span class="exec2-card-sub">ลูกค้าเดิมของเพจนั้นกลับมาซื้อซ้ำต่อเนื่อง (เน้นกำไร)<br>% New + % Migration ≥ ${rules.retentionInflowMin}%</span>
        </div>
      </div>
      <div class="exec2-card cashcow">
        <div class="exec2-card-dot dot-cashcow"></div>
        <div class="exec2-card-text">
          <span class="exec2-card-title">Cash Cow (เสือนอนกิน)</span>
          <span class="exec2-card-sub">แทบไม่มีคนใหม่เลย แต่ลูกค้าเก่าแก่ยังซื้ออยู่ (ไม่ต้องลงแอด)<br>% New + % Migration &lt; ${rules.retentionInflowMin}%</span>
        </div>
      </div>
    </div>

    <div class="exec2-table-header">
      <h3>Strategic Meaning by Sub-Channel</h3>
      <span class="month-label">${currentMonthLabel}</span>
    </div>
    <div class="exec2-definitions">
      <b>Definitions:</b>
      Buyers = unique paying customers this month &middot;
      New Customers = customers making their very first purchase ever &middot;
      New-to-Sub = first purchase on this sub-channel by an existing customer (migrated in) &middot;
      % Migration = New-to-Sub / Buyers &middot;
      % New Share = New Customers / Buyers
    </div>

    <div class="exec2-table-wrapper">
      <table class="exec2-table">
        <thead>
          <tr>
            <th>Sub-Channel</th>
            <th>Revenue</th>
            <th>Buyers</th>
            <th>New Customers</th>
            <th>New-to-Sub</th>
            <th>% Migration</th>
            <th>% New Share</th>
            <th>Category</th>
          </tr>
        </thead>
        <tbody>
  `;

  if (realResults.length === 0) {
    html += `<tr><td colspan="8" style="text-align:center; padding: 30px; color: #999;">No sub-channels found.</td></tr>`;
  } else {
    realResults.forEach(r => {
      html += `
        <tr>
          <td style="font-weight: 700;">${r.subChannel}</td>
          <td>${fmtNum(r.revenue)}</td>
          <td>${fmtNum(r.buyers)}</td>
          <td>${fmtNum(r.newCust)}</td>
          <td>${fmtNum(r.newToSub)}</td>
          <td>${fmtPct(r.pctMig)}</td>
          <td>${fmtPct(r.pctNew)}</td>
          <td>
            <span class="exec2-badge ${r.categoryClass}">
              <span class="badge-dot ${r.dotClass}"></span>
              ${r.category}
            </span>
          </td>
        </tr>
      `;
    });
  }

  html += `
        </tbody>
      </table>
    </div>
  `;

  container.innerHTML = html;
}
