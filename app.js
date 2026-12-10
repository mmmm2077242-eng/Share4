(function() {
  const STORAGE_KEY = 'goods_profit_per_partner_v7';
  const memStore = {};
  let activePartnerFilter = 'ALL';

  function readStorage(k) {
    try { return window.localStorage.getItem(k); }
    catch (e) { return Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null; }
  }
  function writeStorage(k, v) {
    try { window.localStorage.setItem(k, v); }
    catch (e) { memStore[k] = String(v); }
  }
  function getDefaultMonthKey() {
    const now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  }
  function formatMonthArabic(ym) {
    if (!ym || !ym.includes('-')) return ym || '';
    const [y, m] = ym.split('-');
    const months = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    return (months[parseInt(m, 10) - 1] || m) + ' ' + y;
  }
  function createEmptyMonthData() {
    const p1 = { id: 'p_1', name: 'الشريك الأول (أحمد)', capital: 100000, sharePct: 60 };
    const p2 = { id: 'p_2', name: 'الشريك الثاني (محمود)', capital: 50000, sharePct: 50 };
    return {
      partners: [p1, p2],
      generalCosts: 0,
      generalCostSplitMode: 'equal',
      partnerBearsOwnLoss: true,
      items: [{ partnerId: p1.id, name: 'مثال: قميص', qtyBought: 100, buyPrice: 150, qtySold: 40, sellPrice: 220, extraCost: 500 }],
      salesLog: []
    };
  }

  let appData = { currentMonth: getDefaultMonthKey(), months: {} };

  function loadApp() {
    const raw = readStorage(STORAGE_KEY);
    if (raw) {
      try { appData = JSON.parse(raw); } catch (e) {}
    }
    if (!appData || !appData.months || Object.keys(appData.months).length === 0) {
      const k = getDefaultMonthKey();
      appData = { currentMonth: k, months: { [k]: createEmptyMonthData() } };
    }
    if (!appData.months[appData.currentMonth]) {
      appData.currentMonth = Object.keys(appData.months)[0];
    }
    renderMonthDropdown();
    loadCurrentMonthUI();
  }

  function persist() { writeStorage(STORAGE_KEY, JSON.stringify(appData)); }
  function getActiveMonth() { return appData.months[appData.currentMonth]; }
  function getPartnerById(m, pid) {
    return (m.partners || []).find(p => p.id === pid) || (m.partners && m.partners[0]) || { id: 'none', name: 'غير محدد', capital: 0, sharePct: 100 };
  }
  function fmt(n) {
    const num = Number(n);
    if (isNaN(num) || !isFinite(num)) return '0';
    return Number(num.toFixed(2)).toLocaleString('en-US');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  function renderMonthDropdown() {
    const sel = document.getElementById('monthSelect');
    if (!sel) return;
    sel.innerHTML = '';
    Object.keys(appData.months).sort().reverse().forEach(k => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = formatMonthArabic(k);
      if (k === appData.currentMonth) opt.selected = true;
      sel.appendChild(opt);
    });
    const lbl = document.getElementById('currentMonthLabel');
    if (lbl) lbl.textContent = formatMonthArabic(appData.currentMonth);
  }

  function switchMonth(monthKey) {
    if (appData.months[monthKey]) {
      appData.currentMonth = monthKey;
      activePartnerFilter = 'ALL';
      persist();
      renderMonthDropdown();
      loadCurrentMonthUI();
    }
  }

  function loadCurrentMonthUI() {
    const m = getActiveMonth();
    document.getElementById('generalCosts').value = m.generalCosts || 0;
    document.getElementById('generalCostSplitMode').value = m.generalCostSplitMode || 'equal';
    document.getElementById('partnerBearsOwnLoss').checked = m.partnerBearsOwnLoss !== false;
    recalculateAll();
  }

  function saveMonthSettings() {
    const m = getActiveMonth();
    m.generalCosts = parseFloat(document.getElementById('generalCosts').value) || 0;
    m.generalCostSplitMode = document.getElementById('generalCostSplitMode').value || 'equal';
    m.partnerBearsOwnLoss = document.getElementById('partnerBearsOwnLoss').checked;
    persist();
    recalculateAll();
  }

  function calcItemMetrics(item) {
    const qB = parseFloat(item.qtyBought) || 0;
    const pB = parseFloat(item.buyPrice) || 0;
    const qS = parseFloat(item.qtySold) || 0;
    const pS = parseFloat(item.sellPrice) || 0;
    const ext = parseFloat(item.extraCost) || 0;
    const totalBuy = qB * pB;
    const totalSell = qS * pS;
    const soldCostBase = qS * pB + ext;
    const netProfit = totalSell - (qS * pB) - ext;
    const roi = soldCostBase === 0 ? 0 : (netProfit / soldCostBase) * 100;
    const remQty = qB - qS;
    const remValue = remQty * pB;
    return { totalBuy, totalSell, soldCostBase, netProfit, roi, remQty, remValue, ext };
  }

  function recalculateAll() {
    const m = getActiveMonth();
    const partners = m.partners || [];
    const items = m.items || [];
    const pStats = {};
    partners.forEach(p => {
      pStats[p.id] = {
        partner: p, itemCount: 0, buy: 0, sell: 0, extra: 0,
        grossItemProfit: 0, remValue: 0, allocatedGeneralCost: 0,
        netProfit: 0, partnerProfitShare: 0, myProfitShare: 0, due: 0, cashOnHand: 0
      };
    });

    let totalBuy = 0, totalSell = 0, totalExtra = 0, totalRemValue = 0;
    items.forEach(item => {
      const pid = (item.partnerId && pStats[item.partnerId]) ? item.partnerId : (partners[0] ? partners[0].id : null);
      const calc = calcItemMetrics(item);
      totalBuy += calc.totalBuy;
      totalSell += calc.totalSell;
      totalExtra += calc.ext;
      totalRemValue += calc.remValue;
      if (pid && pStats[pid]) {
        pStats[pid].itemCount += 1;
        pStats[pid].buy += calc.totalBuy;
        pStats[pid].sell += calc.totalSell;
        pStats[pid].extra += calc.ext;
        pStats[pid].grossItemProfit += calc.netProfit;
        pStats[pid].remValue += calc.remValue;
      }
    });

    const genCost = parseFloat(m.generalCosts) || 0;
    const splitMode = m.generalCostSplitMode || 'equal';
    const totalCapAll = partners.reduce((a, p) => a + (parseFloat(p.capital) || 0), 0);

    partners.forEach(p => {
      const st = pStats[p.id];
      if (genCost > 0 && partners.length > 0) {
        if (splitMode === 'by_sales' && totalSell > 0) st.allocatedGeneralCost = genCost * (st.sell / totalSell);
        else if (splitMode === 'by_capital' && totalCapAll > 0) st.allocatedGeneralCost = genCost * ((parseFloat(p.capital) || 0) / totalCapAll);
        else st.allocatedGeneralCost = genCost / partners.length;
      }
      st.netProfit = st.grossItemProfit - st.allocatedGeneralCost;
      const pct = (parseFloat(p.sharePct) || 0) / 100;
      const myPct = 1 - pct;
      if (st.netProfit >= 0) {
        st.partnerProfitShare = st.netProfit * pct;
        st.myProfitShare = st.netProfit * myPct;
      } else if (m.partnerBearsOwnLoss) {
        st.partnerProfitShare = st.netProfit;
        st.myProfitShare = 0;
      } else {
        st.partnerProfitShare = st.netProfit * pct;
        st.myProfitShare = st.netProfit * myPct;
      }
      const cap = parseFloat(p.capital) || 0;
      st.due = cap + st.partnerProfitShare;
      st.cashOnHand = cap - st.buy - st.extra - st.allocatedGeneralCost + st.sell;
    });

    const partnersListEl = document.getElementById('partners-list');
    partnersListEl.innerHTML = '';
    let sumPartnersProfit = 0, sumMyTotalProfit = 0, sumAllDue = 0;

    partners.forEach((p, idx) => {
      const st = pStats[p.id];
      sumPartnersProfit += st.partnerProfitShare;
      sumMyTotalProfit += st.myProfitShare;
      sumAllDue += st.due;
      const pct = parseFloat(p.sharePct) || 0;
      const myPct = 100 - pct;

      const div = document.createElement('div');
      div.className = 'partner-row';
      div.innerHTML = `
        <div class="partner-header">
          <div>
            <div class="partner-name">👤 ${esc(p.name)}</div>
            <div class="partner-sub">نسبة الشريك: <strong>${fmt(pct)}%</strong> | نسبتك من بضاعته: <strong>${fmt(myPct)}%</strong> | أصنافه: <strong>${st.itemCount}</strong></div>
          </div>
          <div class="item-actions no-print">
            <button type="button" class="btn-items-link" data-action="view-partner-goods" data-pid="${esc(p.id)}">بضاعته (${st.itemCount})</button>
            <button type="button" class="btn-edit" data-action="edit-partner" data-idx="${idx}">تعديل</button>
            <button type="button" class="btn-del" data-action="del-partner" data-idx="${idx}">حذف</button>
          </div>
        </div>
        <div class="partner-stats">
          <div><span>رأس ماله</span><strong>${fmt(p.capital)} ج</strong></div>
          <div><span>شراء / بيع بضاعته</span><strong>${fmt(st.buy)} / ${fmt(st.sell)} ج</strong></div>
          <div><span>صافي ربح بضاعته</span><strong style="color:${st.netProfit >= 0 ? 'var(--green)' : 'var(--red)'}">${fmt(st.netProfit)} ج</strong></div>
          <div><span>نصيب الشريك من الربح</span><strong style="color:${st.partnerProfitShare >= 0 ? 'var(--accent)' : 'var(--red)'}">${fmt(st.partnerProfitShare)} ج</strong></div>
          <div><span>نصيبك أنت من بضاعته</span><strong style="color:var(--green)">${fmt(st.myProfitShare)} ج</strong></div>
          <div><span>مستحقات الشريك (رأس مال + ربح)</span><strong style="color:var(--amber)">${fmt(st.due)} ج</strong></div>
          <div><span>بضاعة متبقية له</span><strong>${fmt(st.remValue)} ج</strong></div>
          <div><span>كاش بضاعته</span><strong>${fmt(st.cashOnHand)} ج</strong></div>
          <div><span>نصيبه من التكاليف العامة</span><strong>${fmt(st.allocatedGeneralCost)} ج</strong></div>
        </div>
      `;
      partnersListEl.appendChild(div);
    });

    const totalCosts = totalExtra + genCost;
    const totalNetProfit = (totalSell - items.reduce((a, it) => a + (parseFloat(it.qtySold)||0)*(parseFloat(it.buyPrice)||0), 0) - totalExtra) - genCost;

    document.getElementById('sum-capital').textContent = fmt(totalCapAll) + ' ج';
    document.getElementById('sum-buy').textContent = fmt(totalBuy) + ' ج';
    document.getElementById('sum-sell').textContent = fmt(totalSell) + ' ج';
    document.getElementById('sum-costs').textContent = fmt(totalCosts) + ' ج';
    document.getElementById('sum-net-profit').textContent = fmt(totalNetProfit) + ' ج';
    document.getElementById('box-net-profit').className = 'stat-box ' + (totalNetProfit >= 0 ? 'green' : 'red');
    document.getElementById('sum-partners-profit').textContent = fmt(sumPartnersProfit) + ' ج';
    document.getElementById('sum-my-total-profit').textContent = fmt(sumMyTotalProfit) + ' ج';
    document.getElementById('sum-all-due').textContent = fmt(sumAllDue) + ' ج';
    document.getElementById('sum-rem-value').textContent = fmt(totalRemValue) + ' ج';
    document.getElementById('items-count').textContent = items.length;
    document.getElementById('sales-count').textContent = (m.salesLog || []).length;

    renderPartnerFilterPills();
    renderItems();
    if (!document.getElementById('view-sales').classList.contains('hidden')) {
      populateSaleSelect();
      renderSalesLog();
    }
  }

  function renderPartnerFilterPills() {
    const m = getActiveMonth();
    const container = document.getElementById('partnerFilterPills');
    if (!container) return;
    const partners = m.partners || [];
    const items = m.items || [];
    let html = `<button type="button" class="pill-btn ${activePartnerFilter === 'ALL' ? 'active' : ''}" data-filter="ALL">الكل (${items.length})</button>`;
    partners.forEach(p => {
      const cnt = items.filter(it => it.partnerId === p.id).length;
      html += `<button type="button" class="pill-btn ${activePartnerFilter === p.id ? 'active' : ''}" data-filter="${esc(p.id)}">👤 ${esc(p.name)} (${cnt})</button>`;
    });
    container.innerHTML = html;
  }

  function renderItems() {
    const m = getActiveMonth();
    const listEl = document.getElementById('items-list');
    const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
    listEl.innerHTML = '';

    const filtered = (m.items || [])
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        const matchPartner = activePartnerFilter === 'ALL' || item.partnerId === activePartnerFilter;
        const matchSearch = String(item.name || '').toLowerCase().includes(q);
        return matchPartner && matchSearch;
      });

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="card" style="text-align:center; color:var(--muted);">لا توجد أصناف مطابقة. اضغط "+ إضافة صنف بضاعة لشريك".</div>';
      return;
    }

    filtered.forEach(({ item, idx }) => {
      const calc = calcItemMetrics(item);
      const owner = getPartnerById(m, item.partnerId);
      const isProfit = calc.netProfit >= 0;
      const div = document.createElement('div');
      div.className = 'item-card';
      div.innerHTML = `
        <div class="item-header">
          <div>
            <div class="item-name">${idx + 1}. ${esc(item.name)}</div>
            <span class="owner-tag">👤 بضاعة: ${esc(owner.name)}</span>
          </div>
          <span class="item-badge ${isProfit ? 'badge-profit' : 'badge-loss'}">
            ربح: ${fmt(calc.netProfit)} ج (${fmt(calc.roi)}%)
          </span>
        </div>
        <div class="item-metrics">
          <div class="metric"><span>المتاح / المباع</span><strong>${fmt(item.qtyBought)} / ${fmt(item.qtySold)}</strong></div>
          <div class="metric"><span>المتبقي بالمخزن</span><strong>${fmt(calc.remQty)} وحدة</strong></div>
          <div class="metric"><span>سعر الشراء / البيع</span><strong>${fmt(item.buyPrice)} / ${fmt(item.sellPrice)}</strong></div>
          <div class="metric"><span>إجمالي الشراء</span><strong>${fmt(calc.totalBuy)} ج</strong></div>
          <div class="metric"><span>إجمالي البيع</span><strong>${fmt(calc.totalSell)} ج</strong></div>
          <div class="metric"><span>تكاليف إضافية</span><strong>${fmt(item.extraCost)} ج</strong></div>
        </div>
        <div class="item-actions no-print">
          <button type="button" class="btn-sell" data-action="quick-sell" data-idx="${idx}">+ بيع 1</button>
          <button type="button" class="btn-edit" data-action="edit-item" data-idx="${idx}">تعديل</button>
          <button type="button" class="btn-del" data-action="del-item" data-idx="${idx}">حذف</button>
        </div>
      `;
      listEl.appendChild(div);
    });
  }

  function switchTab(tab) {
    ['dashboard', 'items', 'sales'].forEach(t => {
      document.getElementById('tab-' + t).classList.toggle('active', t === tab);
      document.getElementById('view-' + t).classList.toggle('hidden', t !== tab);
    });
    if (tab === 'items') { renderPartnerFilterPills(); renderItems(); }
    else if (tab === 'sales') { populateSaleSelect(); renderSalesLog(); }
  }

  function openModal(id) { document.getElementById(id).classList.add('open'); }
  function closeModal(id) { document.getElementById(id).classList.remove('open'); }

  function openPartnerModal(idx = -1) {
    const m = getActiveMonth();
    document.getElementById('editPartnerIndex').value = idx;
    if (idx >= 0 && m.partners[idx]) {
      const p = m.partners[idx];
      document.getElementById('partnerModalTitle').textContent = 'تعديل بيانات الشريك';
      document.getElementById('partnerName').value = p.name;
      document.getElementById('partnerCapInput').value = p.capital;
      document.getElementById('partnerPctInput').value = p.sharePct;
    } else {
      document.getElementById('partnerModalTitle').textContent = 'إضافة شريك جديد';
      document.getElementById('partnerName').value = '';
      document.getElementById('partnerCapInput').value = 0;
      document.getElementById('partnerPctInput').value = 60;
    }
    previewPartnerPct();
    openModal('partnerModal');
  }

  function previewPartnerPct() {
    const pct = parseFloat(document.getElementById('partnerPctInput').value) || 0;
    document.getElementById('myPartnerPctPreview').value = fmt(100 - pct) + '%';
  }

  function savePartner() {
    const name = document.getElementById('partnerName').value.trim();
    if (!name) { alert('اكتب اسم الشريك'); return; }
    const capital = parseFloat(document.getElementById('partnerCapInput').value) || 0;
    const sharePct = parseFloat(document.getElementById('partnerPctInput').value) || 0;
    const idx = parseInt(document.getElementById('editPartnerIndex').value, 10);
    const m = getActiveMonth();
    if (!Array.isArray(m.partners)) m.partners = [];
    if (idx >= 0) {
      m.partners[idx].name = name;
      m.partners[idx].capital = capital;
      m.partners[idx].sharePct = sharePct;
    } else {
      m.partners.push({ id: 'p_' + Date.now(), name, capital, sharePct });
    }
    persist();
    recalculateAll();
    closeModal('partnerModal');
  }

  function deletePartner(idx) {
    const m = getActiveMonth();
    const p = m.partners[idx];
    if (m.partners.length <= 1) { alert('يجب أن يوجد شريك واحد على الأقل.'); return; }
    if (confirm('حذف الشريك "' + p.name + '"؟ (ستُحذف أيضاً الأصناف المرتبطة به في هذا الشهر)')) {
      m.items = (m.items || []).filter(it => it.partnerId !== p.id);
      m.partners.splice(idx, 1);
      if (activePartnerFilter === p.id) activePartnerFilter = 'ALL';
      persist();
      recalculateAll();
    }
  }

  function openItemModal(idx = -1) {
    const m = getActiveMonth();
    if (!m.partners || m.partners.length === 0) { openPartnerModal(); return; }
    const pSel = document.getElementById('itemPartnerSelect');
    pSel.innerHTML = '';
    m.partners.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name + ' (نسبته: ' + fmt(p.sharePct) + '%)';
      pSel.appendChild(opt);
    });
    document.getElementById('editItemIndex').value = idx;
    if (idx >= 0 && m.items[idx]) {
      const it = m.items[idx];
      document.getElementById('itemModalTitle').textContent = 'تعديل الصنف';
      pSel.value = it.partnerId || m.partners[0].id;
      document.getElementById('itemName').value = it.name;
      document.getElementById('qtyBought').value = it.qtyBought;
      document.getElementById('buyPrice').value = it.buyPrice;
      document.getElementById('qtySold').value = it.qtySold;
      document.getElementById('sellPrice').value = it.sellPrice;
      document.getElementById('extraCost').value = it.extraCost;
    } else {
      document.getElementById('itemModalTitle').textContent = 'إضافة صنف بضاعة لشريك';
      if (activePartnerFilter !== 'ALL') pSel.value = activePartnerFilter;
      document.getElementById('itemName').value = '';
      document.getElementById('qtyBought').value = '';
      document.getElementById('buyPrice').value = '';
      document.getElementById('qtySold').value = '';
      document.getElementById('sellPrice').value = '';
      document.getElementById('extraCost').value = '';
    }
    previewItemCalc();
    openModal('itemModal');
  }

  function previewItemCalc() {
    const calc = calcItemMetrics({
      qtyBought: document.getElementById('qtyBought').value,
      buyPrice: document.getElementById('buyPrice').value,
      qtySold: document.getElementById('qtySold').value,
      sellPrice: document.getElementById('sellPrice').value,
      extraCost: document.getElementById('extraCost').value
    });
    document.getElementById('livePreview').innerHTML =
      'المتبقي: <strong>' + fmt(calc.remQty) + '</strong> | صافي ربح الصنف: <strong>' + fmt(calc.netProfit) + ' ج</strong> (' + fmt(calc.roi) + '%)';
  }

  function saveItem() {
    const name = document.getElementById('itemName').value.trim();
    if (!name) { alert('من فضلك اكتب اسم البضاعة'); return; }
    const itemObj = {
      partnerId: document.getElementById('itemPartnerSelect').value,
      name,
      qtyBought: parseFloat(document.getElementById('qtyBought').value) || 0,
      buyPrice: parseFloat(document.getElementById('buyPrice').value) || 0,
      qtySold: parseFloat(document.getElementById('qtySold').value) || 0,
      sellPrice: parseFloat(document.getElementById('sellPrice').value) || 0,
      extraCost: parseFloat(document.getElementById('extraCost').value) || 0
    };
    const m = getActiveMonth();
    const idx = parseInt(document.getElementById('editItemIndex').value, 10);
    if (idx >= 0) m.items[idx] = itemObj;
    else m.items.push(itemObj);
    persist();
    recalculateAll();
    closeModal('itemModal');
    switchTab('items');
  }

  function quickSell(idx) {
    const m = getActiveMonth();
    const it = m.items[idx];
    const owner = getPartnerById(m, it.partnerId);
    it.qtySold = (parseFloat(it.qtySold) || 0) + 1;
    if (!Array.isArray(m.salesLog)) m.salesLog = [];
    m.salesLog.unshift({
      id: Date.now(), date: new Date().toLocaleString('ar-EG'),
      partnerName: owner.name, itemName: it.name, qty: 1,
      price: parseFloat(it.sellPrice) || 0, total: parseFloat(it.sellPrice) || 0, note: 'بيع سريع'
    });
    persist();
    recalculateAll();
  }

  function deleteItem(idx) {
    const m = getActiveMonth();
    if (confirm('حذف "' + m.items[idx].name + '" من هذا الشهر؟')) {
      m.items.splice(idx, 1);
      persist();
      recalculateAll();
    }
  }

  function populateSaleSelect() {
    const m = getActiveMonth();
    const sel = document.getElementById('logItemSelect');
    sel.innerHTML = '';
    if (!m.items || m.items.length === 0) {
      sel.innerHTML = '<option value="">لا توجد أصناف</option>';
      return;
    }
    m.items.forEach((it, idx) => {
      const opt = document.createElement('option');
      opt.value = idx;
      const owner = getPartnerById(m, it.partnerId);
      const rem = (parseFloat(it.qtyBought) || 0) - (parseFloat(it.qtySold) || 0);
      opt.textContent = it.name + ' [' + owner.name + '] (متبقي: ' + fmt(rem) + ')';
      sel.appendChild(opt);
    });
    autofillLogPrice();
  }

  function autofillLogPrice() {
    const m = getActiveMonth();
    const idx = parseInt(document.getElementById('logItemSelect').value, 10);
    if (!isNaN(idx) && m.items[idx]) document.getElementById('logPrice').value = m.items[idx].sellPrice || 0;
  }

  function recordSaleEntry() {
    const m = getActiveMonth();
    const idx = parseInt(document.getElementById('logItemSelect').value, 10);
    if (isNaN(idx) || !m.items[idx]) { alert('اختر صنفاً أولاً'); return; }
    const qty = parseFloat(document.getElementById('logQty').value) || 0;
    const price = parseFloat(document.getElementById('logPrice').value) || 0;
    const note = document.getElementById('logNote').value.trim();
    if (qty <= 0) { alert('أدخل كمية صحيحة'); return; }
    const item = m.items[idx];
    const owner = getPartnerById(m, item.partnerId);
    item.qtySold = (parseFloat(item.qtySold) || 0) + qty;
    item.sellPrice = price;
    if (!Array.isArray(m.salesLog)) m.salesLog = [];
    m.salesLog.unshift({
      id: Date.now(), date: new Date().toLocaleString('ar-EG'),
      partnerName: owner.name, itemName: item.name, qty, price, total: qty * price, note
    });
    document.getElementById('logNote').value = '';
    document.getElementById('logQty').value = 1;
    persist();
    recalculateAll();
  }

  function renderSalesLog() {
    const m = getActiveMonth();
    const el = document.getElementById('sales-log-list');
    if (!m.salesLog || m.salesLog.length === 0) {
      el.innerHTML = '<div style="text-align:center; color:var(--muted); padding:14px;">لا توجد عمليات بيع مسجلة في هذا الشهر.</div>';
      return;
    }
    el.innerHTML = m.salesLog.map((s, i) => `
      <div class="log-item">
        <div>
          <div class="log-title">${esc(s.itemName)} × ${fmt(s.qty)} <span class="owner-tag">👤 ${esc(s.partnerName || '')}</span></div>
          <div class="log-meta">${esc(s.date)} ${s.note ? '• ' + esc(s.note) : ''}</div>
        </div>
        <div class="log-amount">
          ${fmt(s.total)} ج
          <div class="log-meta no-print" style="cursor:pointer; color:var(--red);" data-action="del-sale" data-idx="${i}">حذف</div>
        </div>
      </div>
    `).join('');
  }

  function openNewMonthModal() {
    const [y, m] = appData.currentMonth.split('-').map(Number);
    const nextDate = new Date(y, m, 1);
    document.getElementById('newMonthValue').value = nextDate.getFullYear() + '-' + String(nextDate.getMonth() + 1).padStart(2, '0');
    openModal('newMonthModal');
  }

  function createNewMonth() {
    const newKey = document.getElementById('newMonthValue').value;
    if (!newKey) { alert('اختر الشهر أولاً'); return; }
    if (appData.months[newKey]) {
      switchMonth(newKey);
      closeModal('newMonthModal');
      return;
    }
    const cur = getActiveMonth();
    const copyPartners = document.getElementById('carryOverPartners').checked;
    const copyStock = document.getElementById('carryOverStock').checked;
    const newPartners = copyPartners ? JSON.parse(JSON.stringify(cur.partners || [])) : [{ id: 'p_' + Date.now(), name: 'الشريك الأول', capital: 0, sharePct: 60 }];
    const validIds = new Set(newPartners.map(p => p.id));
    const fallbackId = newPartners[0].id;
    const newItems = [];
    if (copyStock && Array.isArray(cur.items)) {
      cur.items.forEach(it => {
        const rem = (parseFloat(it.qtyBought) || 0) - (parseFloat(it.qtySold) || 0);
        if (rem > 0) {
          newItems.push({
            partnerId: validIds.has(it.partnerId) ? it.partnerId : fallbackId,
            name: it.name, qtyBought: rem, buyPrice: parseFloat(it.buyPrice) || 0,
            qtySold: 0, sellPrice: parseFloat(it.sellPrice) || 0, extraCost: 0
          });
        }
      });
    }
    appData.months[newKey] = {
      partners: newPartners, generalCosts: 0,
      generalCostSplitMode: cur.generalCostSplitMode || 'equal',
      partnerBearsOwnLoss: cur.partnerBearsOwnLoss !== false,
      items: newItems, salesLog: []
    };
    appData.currentMonth = newKey;
    activePartnerFilter = 'ALL';
    persist();
    renderMonthDropdown();
    loadCurrentMonthUI();
    closeModal('newMonthModal');
  }

  function exportMonthCSV() {
    const m = getActiveMonth();
    let csv = '﻿تقرير شهر: ' + formatMonthArabic(appData.currentMonth) + '

م,الشريك صاحب البضاعة,اسم البضاعة,المتاح,سعر الشراء,المباع,سعر البيع,تكاليف إضافية,إجمالي الشراء,إجمالي البيع,صافي ربح الصنف,المتبقي
';
    (m.items || []).forEach((it, i) => {
      const calc = calcItemMetrics(it);
      const owner = getPartnerById(m, it.partnerId);
      csv += `${i+1},"${owner.name}","${it.name}",${it.qtyBought},${it.buyPrice},${it.qtySold},${it.sellPrice},${it.extraCost},${calc.totalBuy},${calc.totalSell},${calc.netProfit},${calc.remQty}
`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'حساب_بضاعة_الشركاء_' + appData.currentMonth + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  document.addEventListener('click', function(e) {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) { switchTab(tabBtn.getAttribute('data-tab')); return; }
    const filterBtn = e.target.closest('[data-filter]');
    if (filterBtn) {
      activePartnerFilter = filterBtn.getAttribute('data-filter');
      renderPartnerFilterPills();
      renderItems();
      return;
    }
    const closeBtn = e.target.closest('[data-close]');
    if (closeBtn) { closeModal(closeBtn.getAttribute('data-close')); return; }
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const act = actionEl.getAttribute('data-action');
    const idx = parseInt(actionEl.getAttribute('data-idx') || '-1', 10);

    if (act === 'open-partner') openPartnerModal(-1);
    else if (act === 'edit-partner') openPartnerModal(idx);
    else if (act === 'del-partner') deletePartner(idx);
    else if (act === 'save-partner') savePartner();
    else if (act === 'view-partner-goods') { activePartnerFilter = actionEl.getAttribute('data-pid'); switchTab('items'); }
    else if (act === 'open-item') openItemModal(-1);
    else if (act === 'edit-item') openItemModal(idx);
    else if (act === 'del-item') deleteItem(idx);
    else if (act === 'save-item') saveItem();
    else if (act === 'quick-sell') quickSell(idx);
    else if (act === 'record-sale') recordSaleEntry();
    else if (act === 'del-sale') {
      const m = getActiveMonth();
      if (idx >= 0 && m.salesLog) { m.salesLog.splice(idx, 1); persist(); recalculateAll(); }
    }
    else if (act === 'open-new-month') openNewMonthModal();
    else if (act === 'create-month') createNewMonth();
    else if (act === 'export-csv') exportMonthCSV();
    else if (act === 'print-page') window.print();
  });

  document.addEventListener('change', function(e) {
    if (e.target.id === 'monthSelect') switchMonth(e.target.value);
    else if (e.target.id === 'generalCosts' || e.target.id === 'generalCostSplitMode' || e.target.id === 'partnerBearsOwnLoss') saveMonthSettings();
    else if (e.target.id === 'logItemSelect') autofillLogPrice();
  });

  document.addEventListener('input', function(e) {
    if (e.target.id === 'generalCosts') saveMonthSettings();
    else if (e.target.id === 'searchInput') renderItems();
    else if (e.target.id === 'partnerPctInput') previewPartnerPct();
    else if (['qtyBought','buyPrice','qtySold','sellPrice','extraCost'].includes(e.target.id)) previewItemCalc();
  });

  loadApp();
})();