/* Dashboard keuangan: baca JSON dari web app Apps Script (?dk=kunci). Data tidak disimpan di repo. */
(function () {
  'use strict';
  var LS_CFG = 'keu.cfg', LS_DATA = 'keu.data';
  var $ = function (id) { return document.getElementById(id); };
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var state = { data: null, bulanIdx: -1, jenis: 'keluar', tabel: false, saldoTabel: false, periode: 'bulan', asetBulan: '', asetTabel: false, asetTerbuka: false, hariPilih: '' };
  var LS_THEME = 'keu.theme';

  function rp(n) {
    n = Math.round(Number(n) || 0);
    return (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toLocaleString('id-ID');
  }
  function rpPendek(n) {
    var a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a >= 1e9) return s + (a / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M';
    if (a >= 1e6) return s + (a / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
    if (a >= 1e3) return s + Math.round(a / 1e3) + ' rb';
    return s + a;
  }
  function namaBulan(ym, panjang) {
    var p = ym.split('-'), m = BLN[Number(p[1]) - 1];
    return panjang ? m + ' ' + p[0] : m;
  }
  function tglPendek(iso) { if (!iso) return ''; var p = iso.split('-'); return Number(p[2]) + ' ' + BLN[Number(p[1]) - 1]; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // ---- konfigurasi (link dari menu Sheet) ----
  function parseLink(s) {
    s = String(s || '').trim();
    var h = s.indexOf('#') >= 0 ? s.slice(s.indexOf('#') + 1) : s;
    var q = new URLSearchParams(h);
    var api = q.get('api'), dk = q.get('dk');
    if (!api || !dk) return null;
    try { var u = new URL(api); if (u.protocol !== 'https:' || !/(^|\.)script\.google\.com$/.test(u.hostname)) return null; }
    catch (e) { return null; }
    return { api: api, dk: dk };
  }
  function getCfg() { try { return JSON.parse(localStorage.getItem(LS_CFG) || 'null'); } catch (e) { return null; } }
  function setCfg(c) { localStorage.setItem(LS_CFG, JSON.stringify(c)); }

  function tampil(id) { $('setup').hidden = id !== 'setup'; $('main').hidden = id !== 'main'; }

  // ---- ambil data ----
  function muat() {
    var cfg = getCfg(); if (!cfg) return tampil('setup');
    $('refresh').classList.add('spin'); $('err').hidden = true;
    fetch(cfg.api + '?dk=' + encodeURIComponent(cfg.dk), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.pesan) || 'Data tidak terbaca');
        localStorage.setItem(LS_DATA, JSON.stringify(j));
        state.data = j; render();
      })
      .catch(function (e) {
        $('err').textContent = 'Gagal ambil data terbaru: ' + e.message + (state.data ? ' (yang tampil data terakhir)' : '');
        $('err').hidden = false;
      })
      .then(function () { $('refresh').classList.remove('spin'); });
  }

  // ---- render ----
  function render() {
    var d = state.data; if (!d) return;
    tampil('main');
    var t = new Date(d.dibuat);
    $('stamp').textContent = 'Data ' + t.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    $('total').textContent = rp(d.total);
    $('kas').textContent = 'Kas kumulatif (cara RINGKASAN): ' + rp(d.kas);
    if (d.belumKategori > 0) { $('belum').textContent = d.belumKategori + ' transaksi bulan ini belum dikategorikan. Pilih kategorinya di Telegram.'; $('belum').hidden = false; }
    else $('belum').hidden = true;
    if (state.bulanIdx < 0 || state.bulanIdx >= d.bulan.length) state.bulanIdx = d.bulan.length - 1;
    renderChips(); renderSaldo(); renderBulan(); renderAnalitik(); renderChart(); renderPeriode(); renderKat(); renderWallet(); renderAkhir();
    renderAsetMini(); if (state.asetTerbuka) renderAset(false);
    if (!render.sudah) { render.sudah = true; masukBergantian(); }
  }

  function renderChips() {
    var c = $('bulanChips'); c.innerHTML = '';
    state.data.bulan.forEach(function (b, i) {
      var btn = el('button', i === state.bulanIdx ? 'on' : '', namaBulan(b.bulan, true));
      btn.onclick = function () { state.bulanIdx = i; render(); };
      c.appendChild(btn);
    });
    var on = c.querySelector('.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function renderBulan() {
    var b = state.data.bulan[state.bulanIdx], bersih = b.masuk - b.keluar;
    $('sMasuk').textContent = rp(b.masuk);
    $('sKeluar').textContent = rp(b.keluar);
    $('sBersih').textContent = rp(bersih);
    $('sBersih').className = 'mid' + (bersih < 0 ? ' neg' : '');
    $('tfInfo').textContent = b.n + ' catatan · transfer keluar ' + rp(b.tfKeluar) + ' · transfer masuk ' + rp(b.tfMasuk) + ' (tidak dihitung di masuk/keluar)';
  }

  function renderChart() {
    var bl = state.data.bulan.slice(-6), box = $('chart');
    var W = 320, Hh = 170, L = 34, B = 20, T = 8, iw = W - L - 4, ih = Hh - B - T;
    var maks = Math.max(1, Math.max.apply(null, bl.map(function (b) { return Math.max(b.masuk, b.keluar); })));
    var step = Math.pow(10, Math.floor(Math.log10(maks))), top = Math.ceil(maks / step) * step;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Masuk dan keluar enam bulan terakhir');
    function add(tag, a, p) { var e = document.createElementNS(ns, tag); for (var k in a) e.setAttribute(k, a[k]); (p || svg).appendChild(e); return e; }
    for (var g = 0; g <= 2; g++) {
      var v = top * g / 2, y = T + ih - ih * g / 2;
      add('line', { x1: L, x2: W - 4, y1: y, y2: y, 'class': 'grid' });
      var tx = add('text', { x: L - 4, y: y + 3, 'text-anchor': 'end', 'class': 'axis' }); tx.textContent = rpPendek(v);
    }
    var cw = iw / bl.length, bw = Math.min(16, (cw - 10) / 2);
    bl.forEach(function (b, i) {
      var x0 = L + i * cw, cx = x0 + cw / 2;
      var gcol = add('g', { 'class': 'col' + (state.data.bulan.length - 6 + i === state.bulanIdx ? ' on' : '') });
      add('rect', { x: x0 + 1, y: T, width: cw - 2, height: ih, rx: 6, 'class': 'hitbg' }, gcol);
      [[b.masuk, 'b1', cx - bw - 1], [b.keluar, 'b2', cx + 1]].forEach(function (s) {
        var h = Math.max(s[0] > 0 ? 2 : 0, ih * s[0] / top), y = T + ih - h;
        if (h > 0) add('path', { d: barPath(s[2], y, bw, h, Math.min(4, h)), 'class': s[1] }, gcol);
      });
      var lb = add('text', { x: cx, y: Hh - 5, 'text-anchor': 'middle', 'class': 'axis' }, gcol); lb.textContent = namaBulan(b.bulan);
      var hit = add('rect', { x: x0, y: 0, width: cw, height: Hh, 'class': 'hit' }, gcol);
      function show() {
        var tip = $('tip'), r = box.getBoundingClientRect(), pr = box.parentNode.getBoundingClientRect();
        tip.innerHTML = '';
        tip.appendChild(el('div', '', namaBulan(b.bulan, true)));
        tip.appendChild(el('div', '', 'Masuk ' + rp(b.masuk)));
        tip.appendChild(el('div', '', 'Keluar ' + rp(b.keluar)));
        tip.style.left = (r.left - pr.left + (cx / W) * r.width) + 'px';
        tip.style.top = (r.top - pr.top + 4) + 'px';
        tip.hidden = false;
      }
      hit.addEventListener('pointerenter', show); hit.addEventListener('pointerdown', show);
      hit.addEventListener('pointerleave', function () { $('tip').hidden = true; });
      hit.addEventListener('click', function () { state.bulanIdx = state.data.bulan.length - 6 + i; render(); });
    });
    box.innerHTML = ''; box.appendChild(svg);
    // tabel
    var tb = $('chartTbl'); tb.innerHTML = '';
    var tbl = el('table'), hd = el('tr');
    ['Bulan', 'Masuk', 'Keluar', 'Bersih'].forEach(function (h) { hd.appendChild(el('th', '', h)); });
    tbl.appendChild(hd);
    state.data.bulan.slice().reverse().forEach(function (b) {
      var tr = el('tr');
      [namaBulan(b.bulan, true), rp(b.masuk), rp(b.keluar), rp(b.masuk - b.keluar)].forEach(function (c) { tr.appendChild(el('td', '', c)); });
      tbl.appendChild(tr);
    });
    tb.appendChild(tbl);
    box.hidden = state.tabel; tb.hidden = !state.tabel; $('tblToggle').textContent = state.tabel ? 'Grafik' : 'Tabel';
  }
  function barPath(x, y, w, h, r) {
    return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
      'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
  }

  // ---- rekap per kategori, per periode ----
  var PERIODE = [['bulan', null], ['3', 3], ['6', 6], ['12', 12], ['semua', 0]];
  function labelPeriode(p) {
    if (p === 'bulan') return namaBulan(state.data.bulan[state.bulanIdx].bulan, true);
    if (p === 'semua') return 'Semua';
    return p + ' bln';
  }
  function renderPeriode() {
    var c = $('periodeChips'); c.innerHTML = '';
    PERIODE.forEach(function (p) {
      var btn = el('button', p[0] === state.periode ? 'on' : '', labelPeriode(p[0]));
      btn.onclick = function () { state.periode = p[0]; renderPeriode(); renderKat(); };
      c.appendChild(btn);
    });
  }
  function rekapKat() {
    var d = state.data, keluar = state.jenis !== 'masuk', p = state.periode;
    if (p === 'semua') {
      var list = (keluar ? d.katTotal : d.katTotalMasuk) || [];
      var n0 = 0;
      if (d.sejak) { var a = d.sejak.split('-'), z = d.bulan[d.bulan.length - 1].bulan.split('-');
        n0 = (Number(z[0]) - Number(a[0])) * 12 + Number(z[1]) - Number(a[1]) + 1; }
      return { list: list, nBulan: n0, ket: d.sejak ? 'Sejak ' + tglPendek(d.sejak) + ' ' + d.sejak.slice(0, 4) : '' };
    }
    var bl = p === 'bulan' ? [d.bulan[state.bulanIdx]] : d.bulan.slice(-Number(p));
    var o = {};
    bl.forEach(function (b) { (keluar ? b.kat : b.katMasuk).forEach(function (x) { o[x[0]] = (o[x[0]] || 0) + x[1]; }); });
    var lst = Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var ket = bl.length > 1 ? namaBulan(bl[0].bulan, true) + ' sampai ' + namaBulan(bl[bl.length - 1].bulan, true) : '';
    return { list: lst, nBulan: bl.length, ket: ket };
  }
  function renderKat() {
    var r = rekapKat(), list = r.list, multi = state.periode !== 'bulan';
    $('katJudul').textContent = 'Rekap per kategori';
    $('katInfo').textContent = (state.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran') + (r.ket ? ' · ' + r.ket : ' ' + labelPeriode('bulan'));
    var box = $('kat'); box.innerHTML = '';
    if (!list.length) { box.appendChild(el('p', 'muted small', 'Belum ada catatan.')); return; }
    var tot = list.reduce(function (s, x) { return s + x[1]; }, 0), maks = list[0][1] || 1;
    list.forEach(function (x) {
      var row = el('div', 'katrow'), lbl = el('div', 'lbl');
      lbl.appendChild(el('span', '', x[0]));
      var pct = 100 * x[1] / tot;
      lbl.appendChild(el('span', 'v', rp(x[1]) + ' · ' + (pct > 0 && pct < 1 ? '<1' : Math.round(pct)) + '%'));
      var bar = el('div', 'bar'), i = el('i'); i.style.width = Math.max(1, 100 * x[1] / maks) + '%'; bar.appendChild(i);
      row.appendChild(lbl); row.appendChild(bar);
      if (multi && r.nBulan > 1) row.appendChild(el('div', 'muted small', 'Rata-rata ' + rp(x[1] / r.nBulan) + ' per bulan'));
      box.appendChild(row);
    });
    var sum = el('div', 'katsum');
    sum.appendChild(el('span', '', 'Total' + (multi && r.nBulan > 1 ? ' (' + r.nBulan + ' bulan)' : '')));
    sum.appendChild(el('span', 'v', rp(tot)));
    box.appendChild(sum);
  }

  // ---- analitik ----
  function renderAnalitik() {
    var d = state.data, i = state.bulanIdx, b = d.bulan[i], prev = d.bulan[i - 1];
    var enam = d.bulan.slice(Math.max(0, i - 5), i + 1);
    var rata = enam.reduce(function (s, x) { return s + x.keluar; }, 0) / enam.length;
    $('aRata').textContent = rp(rata);
    $('aRataK').textContent = 'per bulan, ' + enam.length + ' bln s.d. ' + namaBulan(b.bulan);
    function simpan(x) { return x && x.masuk > 0 ? (x.masuk - x.keluar) / x.masuk : null; }
    var sNow = simpan(b), sPrev = simpan(prev);
    $('aSimpan').textContent = sNow == null ? '–' : (Math.round(sNow * 1000) / 10).toLocaleString('id-ID') + '%';
    $('aSimpan').className = 'mid' + (sNow != null && sNow < 0 ? ' neg' : '');
    var k = $('aSimpanK'); k.className = 'muted small';
    if (sNow == null) k.textContent = 'belum ada pemasukan ' + namaBulan(b.bulan);
    else if (sPrev == null) k.textContent = namaBulan(b.bulan) + ', dari pemasukan';
    else { var dlt = sNow - sPrev;
      k.textContent = namaBulan(b.bulan) + ', ' + (dlt >= 0 ? 'naik' : 'turun') + ' dari ' + (Math.round(sPrev * 1000) / 10).toLocaleString('id-ID') + '%';
      k.className = 'small ' + (dlt >= 0 ? 'up' : 'down'); }
    // kategori dengan kenaikan terbesar dibanding bulan sebelumnya
    var lalu = {}; (prev ? prev.kat : []).forEach(function (x) { lalu[x[0]] = x[1]; });
    var best = null;
    b.kat.forEach(function (x) { var dl = x[1] - (lalu[x[0]] || 0); if (x[0] !== '(belum)' && dl > 0 && (!best || dl > best[1])) best = [x[0], dl]; });
    $('aNaik').textContent = best ? best[0] : '–';
    $('aNaikK').textContent = best ? '+' + rp(best[1]) + ' dari ' + (prev ? namaBulan(prev.bulan) : 'bulan lalu') : 'tidak ada yang naik';
    $('aBelum').textContent = d.belumKategori + ' transaksi';
    $('aBelumK').textContent = d.belumKategori ? 'bulan ini, pilih di Telegram' : 'bulan ini semua sudah';
  }

  function renderSaldo() {
    var bl = state.data.bulan.slice(-6), box = $('saldoChart'), ns = 'http://www.w3.org/2000/svg';
    var W = 320, Hh = 150, L = 40, R = 10, B = 20, T = 10, iw = W - L - R, ih = Hh - B - T;
    var vals = bl.map(function (b) { return b.saldoAkhir; });
    if (vals.some(function (v) { return typeof v !== 'number'; })) { box.innerHTML = '<p class="muted small">Perlu versi bot terbaru.</p>'; return; }
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.02, 1);
    lo -= pad; hi += pad;
    var svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Total saldo akhir bulan, enam bulan terakhir');
    function add(tag, a, p) { var e = document.createElementNS(ns, tag); for (var k in a) e.setAttribute(k, a[k]); (p || svg).appendChild(e); return e; }
    var X = function (i) { return L + (bl.length === 1 ? iw / 2 : iw * i / (bl.length - 1)); };
    var Y = function (v) { return T + ih - ih * (v - lo) / (hi - lo); };
    for (var g = 0; g <= 2; g++) {
      var v = lo + (hi - lo) * g / 2, y = Y(v);
      add('line', { x1: L, x2: W - R, y1: y, y2: y, 'class': 'grid' });
      add('text', { x: L - 4, y: y + 3, 'text-anchor': 'end', 'class': 'axis' }).textContent = rpPendek(v);
    }
    add('path', { d: vals.map(function (v, i) { return (i ? 'L' : 'M') + X(i) + ',' + Y(v); }).join(''), 'class': 'line' });
    var cross = add('line', { x1: 0, x2: 0, y1: T, y2: T + ih, 'class': 'cross', visibility: 'hidden' });
    bl.forEach(function (b, i) {
      add('text', { x: X(i), y: Hh - 5, 'text-anchor': i === 0 ? 'start' : i === bl.length - 1 ? 'end' : 'middle', 'class': 'axis' }).textContent = namaBulan(b.bulan);
    });
    var dot = add('circle', { cx: X(bl.length - 1), cy: Y(vals[vals.length - 1]), r: 4, 'class': 'dot' });
    var hit = add('rect', { x: L - 10, y: 0, width: iw + 20, height: Hh, 'class': 'hit' });
    function show(ev) {
      var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W;
      var i = Math.max(0, Math.min(bl.length - 1, Math.round((x - L) / (iw / Math.max(1, bl.length - 1)))));
      cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(vals[i]));
      var tip = $('saldoTip'), pr = box.parentNode.getBoundingClientRect();
      tip.innerHTML = ''; tip.appendChild(el('div', '', 'Akhir ' + namaBulan(bl[i].bulan, true)));
      tip.appendChild(el('div', '', rp(vals[i])));
      tip.style.left = (r.left - pr.left + X(i) / W * r.width) + 'px'; tip.style.top = (r.top - pr.top + 4) + 'px'; tip.hidden = false;
    }
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', function () {
      $('saldoTip').hidden = true; cross.setAttribute('visibility', 'hidden');
      dot.setAttribute('cx', X(bl.length - 1)); dot.setAttribute('cy', Y(vals[vals.length - 1]));
    });
    box.innerHTML = ''; box.appendChild(svg);
    var tb = $('saldoTbl'); tb.innerHTML = '';
    var tbl = el('table'), hd = el('tr'); ['Akhir bulan', 'Total saldo', 'Perubahan'].forEach(function (x) { hd.appendChild(el('th', '', x)); }); tbl.appendChild(hd);
    state.data.bulan.slice().reverse().forEach(function (b, j, arr) {
      var tr = el('tr'), sebelum = arr[j + 1];
      [namaBulan(b.bulan, true), rp(b.saldoAkhir), sebelum ? rp(b.saldoAkhir - sebelum.saldoAkhir) : ''].forEach(function (c) { tr.appendChild(el('td', '', c)); });
      tbl.appendChild(tr);
    });
    tb.appendChild(tbl);
    box.hidden = state.saldoTabel; tb.hidden = !state.saldoTabel; $('saldoTblToggle').textContent = state.saldoTabel ? 'Grafik' : 'Tabel';
  }

  function renderWallet() {
    var box = $('wallet'); box.innerHTML = '';
    var isi = state.data.saldo.filter(function (w) { return w.saldo; }).length;
    $('walletRingkas').textContent = state.data.saldo.length + ' wallet · ' + isi + ' berisi · ' + rp(state.data.total);
    var utangKK = state.data.aset && state.data.aset.sekarang ? state.data.aset.sekarang.utang || 0 : 0;
    state.data.saldo.forEach(function (w, i) {
      var r = el('div', 'row'); r.style.setProperty('--i', i);
      var kk = utangKK && /kartu kredit/i.test(w.nama) && !w.saldo;
      r.appendChild(el('span', '', w.nama + (kk ? ' (tagihan)' : '')));
      var nilai = kk ? utangKK : w.saldo;
      r.appendChild(el('span', 'v' + (nilai < 0 ? ' neg' : ''), (nilai < 0 ? '−' : '') + rp(Math.abs(nilai)))); box.appendChild(r);
    });
  }

  function renderAkhir() {
    var box = $('akhir'); box.innerHTML = '';
    var a0 = state.data.akhir[0];
    $('akhirRingkas').textContent = state.data.akhir.length + ' transaksi' + (a0 ? ' · terbaru ' + tglPendek(a0.tgl) + ' ' + (a0.desk || a0.tipe) : '');
    state.data.akhir.forEach(function (t, i) {
      var r = el('div', 'tx'), kiri = el('div');
      r.style.setProperty('--i', i);
      kiri.style.minWidth = '0';
      kiri.appendChild(el('div', 'd', t.desk || t.tipe));
      var meta = tglPendek(t.tgl) + ' · ' + (t.kat || (t.tipe === 'Pindah Wallet' ? 'Pindah wallet' : 'belum dikategorikan')) + ' · ' + t.wal + (t.ke ? ' → ' + t.ke : '');
      kiri.appendChild(el('div', 'm', meta));
      var masuk = t.tipe === 'Pemasukan' || t.tipe === 'Transfer Masuk', pindah = t.tipe === 'Pindah Wallet';
      var v = el('div', 'v' + (masuk ? ' in' : ''), (pindah ? '' : masuk ? '+' : '−') + rp(t.jml));
      r.appendChild(kiri); r.appendChild(v); box.appendChild(r);
    });
  }


  function masukBergantian() {
    if (kurangGerak) return;
    var n = 0;
    Array.prototype.forEach.call(document.querySelectorAll('#main > .card, #main > .grid3, #main > .grid2, #main > button.card, #main > nav'), function (e) {
      if (e.hidden) return;
      e.style.setProperty('--d', (n++ * 55) + 'ms'); e.classList.remove('naik'); void e.offsetWidth; e.classList.add('naik');
      e.addEventListener('animationend', function lepas(ev) { if (ev.target === e) { e.classList.remove('naik'); e.removeEventListener('animationend', lepas); } });
    });
  }

  // ================= Pertumbuhan aset =================
  var BLN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  var kurangGerak = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function bertanda(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + rp(Math.abs(n)); }
  function bertandaPendek(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + rpPendek(Math.abs(n)); }
  function kelasTanda(n) { return n > 0 ? 'up2' : n < 0 ? 'down2' : 'muted'; }
  function hitungNaik(el, ke, fmt) {
    fmt = fmt || rp;
    if (kurangGerak) { el.textContent = fmt(ke); return; }
    var dari = Number(el.dataset.v || 0), t0 = performance.now(), dur = 650;
    el.dataset.v = ke;
    (function langkah(t) {
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(dari + (ke - dari) * e));
      if (k < 1) requestAnimationFrame(langkah);
    })(t0);
  }
  function asetData() { return state.data && state.data.aset; }
  function harianMap() { var m = {}; (asetData().harian || []).forEach(function (h) { m[h.tgl] = h; }); return m; }
  function hariIniIso() { var h = asetData().harian; return h.length ? h[h.length - 1].tgl : new Date().toISOString().slice(0, 10); }

  function renderAsetMini() {
    var a = asetData(), card = $('asetCard');
    if (!a || !a.sekarang) { card.hidden = true; return; }
    card.hidden = false;
    hitungNaik($('asetTotalMini'), a.sekarang.total);
    var h = a.harian || [], akhir = h[h.length - 1];
    var el = $('asetPnlMini');
    if (akhir && h.length > 1) { el.textContent = 'Hari ini ' + bertanda(akhir.pnl); el.className = 'small ' + kelasTanda(akhir.pnl); }
    else { el.textContent = 'Riwayat harian mulai tercatat hari ini'; el.className = 'small muted'; }
    var pts = h.slice(-30).map(function (x) { return x.total; }), svg = $('asetSpark');
    svg.innerHTML = '';
    if (pts.length > 1) {
      var lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts), rg = hi - lo || 1;
      var d = pts.map(function (v, i) { return (i ? 'L' : 'M') + (i * 100 / (pts.length - 1)).toFixed(1) + ',' + (30 - (v - lo) / rg * 28).toFixed(1); }).join('');
      var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); svg.appendChild(p);
    }
  }

  function bukaAset(dariRiwayat) {
    if (!asetData()) return;
    var v = $('asetView');
    state.asetTerbuka = true;
    if (!state.asetBulan) state.asetBulan = hariIniIso().slice(0, 7);
    renderAset(true);
    v.hidden = false; v.setAttribute('aria-hidden', 'false');
    void v.offsetWidth;
    v.classList.add('open'); $('main').classList.add('mundur');
    v.scrollTop = 0;
    if (!dariRiwayat) history.pushState({ v: 'aset' }, '', '#aset');
  }
  function tutupAset() {
    var v = $('asetView');
    state.asetTerbuka = false;
    v.classList.remove('open'); $('main').classList.remove('mundur');
    v.setAttribute('aria-hidden', 'true');
    setTimeout(function () { if (!state.asetTerbuka) v.hidden = true; }, kurangGerak ? 0 : 340);
  }

  function renderAset(animasi) {
    var a = asetData(); if (!a) return;
    var n = a.sekarang, h = a.harian || [], akhir = h[h.length - 1];
    $('asetStamp').textContent = 'Harga ' + new Date(state.data.dibuat).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    hitungNaik($('asetTotal'), n.total);
    var hi = $('asetHariIni');
    if (akhir && h.length > 1) { hi.textContent = 'P&L hari ini ' + bertanda(akhir.pnl); hi.className = 'small ' + kelasTanda(akhir.pnl); }
    else { hi.textContent = 'Kalender mulai terisi dari hari ini, satu kotak per hari.'; hi.className = 'small muted'; }
    $('asetRupiah').textContent = rp(n.rupiah); $('asetLain').textContent = rp(n.lain);
    $('asetUtangBox').hidden = !n.utang; $('asetUtang').textContent = n.utang ? '−' + rp(Math.abs(n.utang)) : '';
    renderKomposisi();
    renderAsetBulan(animasi ? '' : null);
  }

  function renderKomposisi() {
    var n = asetData().sekarang, box = $('komposisi'); box.innerHTML = '';
    var rows = [{ nama: 'Rupiah di rekening', sub: 'Mandiri, BCA, Indodax (Rupiah)', nilai: n.rupiah }].concat(n.item.map(function (it) {
      if (it.utang) return { nama: 'Tagihan kartu kredit · ' + it.platform.replace(/\s*\(tagihan\)/i, ''), sub: 'Utang, bertambah dari email belanja kartu', nilai: it.nilai };
      return { nama: it.aset + ' · ' + it.platform, sub: (Math.abs(it.jumlah) >= 1 ? it.jumlah.toLocaleString('id-ID', { maximumFractionDigits: 2 }) : it.jumlah.toLocaleString('id-ID', { maximumFractionDigits: 8 })) + ' ' + it.aset + (it.harga ? ' × ' + rp(it.harga) : ''), nilai: it.nilai };
    }));
    var maks = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.nilai || 0); }).concat([1]));
    rows.forEach(function (r) {
      var d = el('div', 'komp'), l = el('div', 'lbl');
      l.appendChild(el('span', '', r.nama));
      l.appendChild(el('span', 'v' + (r.nilai < 0 ? ' neg' : ''), r.nilai === null ? 'harga belum ada' : rp(r.nilai)));
      d.appendChild(l);
      var sb = el('div', 'sub'); sb.appendChild(el('span', '', r.sub));
      if (r.nilai !== null && n.total > 0) sb.appendChild(el('span', '', Math.round(100 * r.nilai / n.total) + '%'));
      d.appendChild(sb);
      var bar = el('div', 'bar'), i = el('i'); i.style.width = Math.max(1, 100 * Math.abs(r.nilai || 0) / maks) + '%';
      if (r.nilai < 0) i.style.background = 'var(--bad)';
      bar.appendChild(i); d.appendChild(bar);
      box.appendChild(d);
    });
    if (n.kurang && n.kurang.length) box.appendChild(el('p', 'muted small', 'Harga belum terambil: ' + n.kurang.join(', ') + '. Nilainya belum ikut total.'));
  }

  function daftarBulanAset() {
    var h = asetData().harian || [], set = {};
    h.forEach(function (x) { set[x.tgl.slice(0, 7)] = 1; });
    set[hariIniIso().slice(0, 7)] = 1;
    return Object.keys(set).sort();
  }
  function pindahBulan(arah) {
    var list = daftarBulanAset(), i = list.indexOf(state.asetBulan);
    var j = i + arah; if (j < 0 || j >= list.length) return;
    state.asetBulan = list[j]; state.hariPilih = '';
    renderAsetBulan(arah < 0 ? 'kiri' : 'kanan');
  }

  function renderAsetBulan(arah) {
    var bln = state.asetBulan, p = bln.split('-'), y = Number(p[0]), m = Number(p[1]);
    var list = daftarBulanAset(), idx = list.indexOf(bln);
    $('blnLabel').textContent = BLN_PANJANG[m - 1] + ' ' + y + ' ▾';
    $('blnPrev').disabled = idx <= 0; $('blnNext').disabled = idx >= list.length - 1;
    var map = harianMap(), hariIni = hariIniIso();
    var rows = (asetData().harian || []).filter(function (x) { return x.tgl.slice(0, 7) === bln; });
    // ringkasan
    var pnl = rows.reduce(function (s, x) { return s + (x.pnl || 0); }, 0);
    var naik = rows.filter(function (x) { return x.pnl > 0; }).length, turun = rows.filter(function (x) { return x.pnl < 0; }).length;
    var mp = $('mPnl'); mp.textContent = rows.length > 1 || (rows[0] && rows[0].pnl) ? bertandaPendek(pnl) : '–'; mp.title = bertanda(pnl); mp.className = 'mid ' + kelasTanda(pnl);
    $('mHari').textContent = naik + ' / ' + turun;
    var semua = asetData().harian || [], awalIdx = semua.indexOf(rows[0]);
    var dasar = awalIdx > 0 ? semua[awalIdx - 1].total : (rows[0] ? rows[0].total : 0);
    var ubah = rows.length ? rows[rows.length - 1].total - dasar : 0;
    var mu = $('mUbah'); mu.textContent = rows.length > 1 || awalIdx > 0 ? bertandaPendek(ubah) : '–'; mu.title = bertanda(ubah); mu.className = 'mid ' + kelasTanda(ubah);
    renderAsetChart(rows, arah !== null);
    // kalender
    var cal = $('cal'); cal.innerHTML = '';
    var hari1 = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), geser = (hari1 + 6) % 7, nHari = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var maks = Math.max.apply(null, rows.map(function (x) { return Math.abs(x.pnl || 0); }).concat([1]));
    for (var k = 0; k < geser; k++) cal.appendChild(el('button', 'kosong'));
    for (var dd = 1; dd <= nHari; dd++) {
      var iso = bln + '-' + (dd < 10 ? '0' : '') + dd, x = map[iso];
      var b = el('button', 'press' + (x ? '' : ' tanpa') + (iso === hariIni ? ' hariini' : '') + (iso === state.hariPilih ? ' pilih' : ''));
      b.type = 'button';
      b.style.animationDelay = kurangGerak ? '0s' : ((geser + dd) * 12) + 'ms';
      b.appendChild(el('span', 'tg', String(dd)));
      if (x) {
        var kuat = Math.round(14 + 46 * Math.abs(x.pnl || 0) / maks);
        if (x.pnl) b.style.background = 'color-mix(in srgb, ' + (x.pnl > 0 ? 'var(--good)' : 'var(--bad)') + ' ' + kuat + '%, var(--surface-2))';
        b.appendChild(el('span', 'pv', x.pnl ? bertandaPendek(x.pnl) : '0'));
        b.setAttribute('aria-label', dd + ' ' + BLN_PANJANG[m - 1] + ', P&L ' + bertanda(x.pnl || 0));
        (function (iso2) { b.onclick = function () { state.hariPilih = iso2; renderAsetBulan(null); }; })(iso);
      } else {
        b.appendChild(el('span', 'pv', ''));
        b.disabled = true;
      }
      cal.appendChild(b);
    }
    // detail hari
    var det = $('calDetail'), xp = map[state.hariPilih];
    if (xp && state.hariPilih.slice(0, 7) === bln) {
      det.innerHTML = ''; det.hidden = false;
      var t = new Date(state.hariPilih + 'T00:00:00Z');
      det.appendChild(el('div', 'th', HARI[t.getUTCDay()] + ', ' + t.getUTCDate() + ' ' + BLN_PANJANG[t.getUTCMonth()] + ' ' + t.getUTCFullYear() + (xp.live ? ' (sementara, nilai sekarang)' : '')));
      var i2 = semua.indexOf(xp), sebelum = i2 > 0 ? semua[i2 - 1] : null;
      [['P&L harga', bertanda(xp.pnl || 0), kelasTanda(xp.pnl)], ['Total aset', rp(xp.total), ''],
       ['Perubahan total', sebelum ? bertanda(xp.total - sebelum.total) : '–', sebelum ? kelasTanda(xp.total - sebelum.total) : ''],
       ['Rekening / kripto', rp(xp.rupiah) + ' / ' + rp(xp.lain), '']].forEach(function (r) {
        var row = el('div', 'row'); row.appendChild(el('span', 'muted', r[0])); row.appendChild(el('span', 'v ' + r[2], r[1])); det.appendChild(row);
      });
      if (sebelum) det.appendChild(el('p', 'muted small', 'Perubahan total juga termasuk uang masuk/keluar; P&L harga hanya dari naik-turunnya harga.'));
    } else det.hidden = true;
    // tabel
    var tb = $('asetTbl'); tb.innerHTML = '';
    var tbl = el('table'), hd = el('tr'); ['Tanggal', 'Total aset', 'P&L'].forEach(function (x2) { hd.appendChild(el('th', '', x2)); }); tbl.appendChild(hd);
    rows.slice().reverse().forEach(function (x2) {
      var tr = el('tr'); [tglPendek(x2.tgl), rp(x2.total), bertanda(x2.pnl || 0)].forEach(function (c) { tr.appendChild(el('td', '', c)); }); tbl.appendChild(tr);
    });
    tb.appendChild(tbl);
    $('asetChart').hidden = state.asetTabel; tb.hidden = !state.asetTabel; $('asetTblToggle').textContent = state.asetTabel ? 'Grafik' : 'Tabel';
    // daftar bulan
    var bl = $('blnList'); bl.innerHTML = '';
    list.slice().reverse().forEach(function (b2) {
      var q = b2.split('-'), btn = el('button', 'press' + (b2 === bln ? ' on' : ''), BLN_PANJANG[Number(q[1]) - 1].slice(0, 3) + ' ' + q[0]);
      btn.onclick = function () { var dir = b2 < state.asetBulan ? 'kiri' : 'kanan'; state.asetBulan = b2; state.hariPilih = ''; bl.hidden = true; renderAsetBulan(dir); };
      bl.appendChild(btn);
    });
    if (arah) { var box = $('blnBox'); box.classList.remove('kiri', 'kanan'); void box.offsetWidth; box.classList.add(arah); }
  }

  function renderAsetChart(rows, animasi) {
    var box = $('asetChart'), ns = 'http://www.w3.org/2000/svg';
    box.innerHTML = '';
    if (!rows.length) { box.appendChild(el('p', 'muted small', 'Belum ada catatan di bulan ini.')); return; }
    var p0 = rows[0].tgl.split('-'), nHari = new Date(Date.UTC(Number(p0[0]), Number(p0[1]), 0)).getUTCDate();
    var W = 320, Hh = 150, L = 40, R = 10, B = 20, T = 10, iw = W - L - R, ih = Hh - B - T;
    var vals = rows.map(function (x) { return x.total; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.01, 1);
    lo -= pad; hi += pad;
    var X = function (iso) { return L + iw * (Number(iso.slice(8, 10)) - 1) / Math.max(1, nHari - 1); };
    var Y = function (v) { return T + ih - ih * (v - lo) / (hi - lo); };
    var svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Total aset per hari');
    function add(tag, a, par) { var e = document.createElementNS(ns, tag); for (var k in a) e.setAttribute(k, a[k]); (par || svg).appendChild(e); return e; }
    for (var g = 0; g <= 2; g++) {
      var v = lo + (hi - lo) * g / 2, y = Y(v);
      add('line', { x1: L, x2: W - R, y1: y, y2: y, 'class': 'grid' });
      add('text', { x: L - 4, y: y + 3, 'text-anchor': 'end', 'class': 'axis' }).textContent = rpPendek(v);
    }
    [1, 8, 15, 22, nHari].forEach(function (dd) {
      add('text', { x: L + iw * (dd - 1) / Math.max(1, nHari - 1), y: Hh - 5, 'text-anchor': dd === 1 ? 'start' : dd === nHari ? 'end' : 'middle', 'class': 'axis' }).textContent = String(dd);
    });
    var d = rows.map(function (x, i) { return (i ? 'L' : 'M') + X(x.tgl).toFixed(1) + ',' + Y(x.total).toFixed(1); }).join('');
    if (rows.length > 1) {
      add('path', { d: d + 'L' + X(rows[rows.length - 1].tgl).toFixed(1) + ',' + (T + ih) + 'L' + X(rows[0].tgl).toFixed(1) + ',' + (T + ih) + 'Z', 'class': 'area2' });
      var garis = add('path', { d: d, 'class': 'line2' + (animasi && !kurangGerak ? ' gambar' : '') });
      try { garis.style.setProperty('--pj', Math.ceil(garis.getTotalLength ? garis.getTotalLength() || 600 : 600)); } catch (e) { garis.style.setProperty('--pj', 600); }
    }
    var dot = add('circle', { cx: X(rows[rows.length - 1].tgl), cy: Y(vals[vals.length - 1]), r: 4, 'class': 'dot' });
    var cross = add('line', { x1: 0, x2: 0, y1: T, y2: T + ih, 'class': 'cross', visibility: 'hidden' });
    var hit = add('rect', { x: L - 10, y: 0, width: iw + 20, height: Hh, 'class': 'hit' });
    function show(ev) {
      var r = svg.getBoundingClientRect(), xx = (ev.clientX - r.left) / r.width * W, best = 0, bd = 1e9;
      rows.forEach(function (x, i) { var dx = Math.abs(X(x.tgl) - xx); if (dx < bd) { bd = dx; best = i; } });
      var x = rows[best];
      cross.setAttribute('x1', X(x.tgl)); cross.setAttribute('x2', X(x.tgl)); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', X(x.tgl)); dot.setAttribute('cy', Y(x.total));
      var tip = $('asetTip'), pr = box.parentNode.getBoundingClientRect();
      tip.innerHTML = ''; tip.appendChild(el('div', '', tglPendek(x.tgl))); tip.appendChild(el('div', '', rp(x.total))); tip.appendChild(el('div', '', 'P&L ' + bertanda(x.pnl || 0)));
      tip.style.left = (r.left - pr.left + X(x.tgl) / W * r.width) + 'px'; tip.style.top = (r.top - pr.top + 4) + 'px'; tip.hidden = false;
    }
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', function () { $('asetTip').hidden = true; cross.setAttribute('visibility', 'hidden'); });
    box.appendChild(svg);
    if (rows.length === 1) box.appendChild(el('p', 'muted small', 'Garis mulai terlihat setelah ada 2 hari catatan.'));
  }

  // ---- event ----
  $('setupForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var c = parseLink($('setupLink').value);
    if (!c) { $('setupErr').textContent = 'Link tidak dikenali. Salin ulang seluruh link dari menu Sheet.'; $('setupErr').hidden = false; return; }
    setCfg(c); $('setupLink').value = ''; muat();
  });
  $('refresh').addEventListener('click', muat);
  $('reset').addEventListener('click', function () {
    localStorage.removeItem(LS_CFG); localStorage.removeItem(LS_DATA); state.data = null; tampil('setup');
  });
  $('tblToggle').addEventListener('click', function () { state.tabel = !state.tabel; renderChart(); });
  $('saldoTblToggle').addEventListener('click', function () { state.saldoTabel = !state.saldoTabel; renderSaldo(); });
  $('asetCard').addEventListener('click', function () { bukaAset(false); });
  // Kartu lipat: tertutup bawaan, ingat pilihan terakhir.
  ['lipWallet', 'lipAkhir'].forEach(function (id) {
    var c = $(id), b = c.querySelector('.liphead'), key = 'keu.' + id;
    function set(buka, anim) {
      c.classList.toggle('buka', buka); b.setAttribute('aria-expanded', buka ? 'true' : 'false');
      if (buka && anim) { c.classList.remove('animasi'); void c.offsetWidth; c.classList.add('animasi'); }
    }
    var simpan = null; try { simpan = localStorage.getItem(key); } catch (e) {}
    set(simpan === '1', false);
    b.addEventListener('click', function () {
      var buka = !c.classList.contains('buka'); set(buka, true);
      try { localStorage.setItem(key, buka ? '1' : '0'); } catch (e) {}
      if (buka && !kurangGerak) setTimeout(function () { c.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 180);
    });
  });
  $('asetBack').addEventListener('click', function () { if (history.state && history.state.v === 'aset') history.back(); else tutupAset(); });
  $('blnPrev').addEventListener('click', function () { pindahBulan(-1); });
  $('blnNext').addEventListener('click', function () { pindahBulan(1); });
  $('blnLabel').addEventListener('click', function () { $('blnList').hidden = !$('blnList').hidden; });
  $('asetTblToggle').addEventListener('click', function () { state.asetTabel = !state.asetTabel; renderAsetBulan(null); });
  window.addEventListener('popstate', function () { if (location.hash === '#aset') { if (!state.asetTerbuka) bukaAset(true); } else if (state.asetTerbuka) tutupAset(); });

  // ---- mode terang / gelap ----
  var IKON_BULAN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var IKON_MATAHARI = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function modeSekarang() { var t = document.documentElement.getAttribute('data-theme'); return t || (mq && mq.matches ? 'dark' : 'light'); }
  function pasangTema() {
    var gelap = modeSekarang() === 'dark';
    $('theme').innerHTML = gelap ? IKON_MATAHARI : IKON_BULAN;
    $('theme').setAttribute('aria-label', gelap ? 'Pakai mode terang' : 'Pakai mode gelap');
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) { m.setAttribute('content', gelap ? '#151515' : '#f6f6f4'); });
  }
  $('theme').addEventListener('click', function () {
    var baru = modeSekarang() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', baru);
    try { localStorage.setItem(LS_THEME, baru); } catch (e) {}
    pasangTema();
  });
  if (mq && mq.addEventListener) mq.addEventListener('change', pasangTema);
  pasangTema();
  document.querySelectorAll('#jenisSeg button').forEach(function (b) {
    b.addEventListener('click', function () {
      state.jenis = b.getAttribute('data-jenis');
      document.querySelectorAll('#jenisSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
      renderKat();
    });
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && getCfg()) muat(); });

  // ---- mulai ----
  var dariLink = location.hash === '#aset' ? null : parseLink(location.hash);
  if (dariLink) { setCfg(dariLink); history.replaceState(null, '', location.pathname); }
  try { state.data = JSON.parse(localStorage.getItem(LS_DATA) || 'null'); } catch (e) { state.data = null; }
  if (!getCfg()) tampil('setup'); else { if (state.data) render(); muat(); }
  if ('serviceWorker' in navigator) {
    // Versi baru terpasang -> muat ulang sekali supaya tampilan langsung yang terbaru.
    var adaSw = !!navigator.serviceWorker.controller, sudahMuat = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!adaSw || sudahMuat) return; sudahMuat = true; location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) { reg.update(); }).catch(function () {});
  }
})();
