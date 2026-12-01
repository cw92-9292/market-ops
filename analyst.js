/* Market Ops Live — 분석 도구
   긴 흐름·변동성·국내 프리미엄·예측 되짚어 보기·파생·거시·기사 분위기·일정·현물 ETF·온체인·스테이블코인·내보내기
   자료: data/hist.json(2013~ 일별), data/daily.json(날마다 쌓는 값), data/deriv.json(만기별 선물), data/events.json(일정) + 거래소 공개 시세(화면에서 직접) */
(() => {
  const MO = window.MO; if (!MO || !window.d3) return;
  const { $, st, f0, f2, C, load } = MO;
  const DAY = 864e5, iso = (t) => new Date(t).toISOString().slice(0, 10), utc0 = (d) => Date.parse(d + "T00:00:00Z");
  const A = { hist: null, daily: null, events: null, deriv: null, T: null, dm: new Map(), range: 365, log: true, ev: true, prem: null, binFr: null, live: null, evRows: [] };
  const X = {}; // 내보내기 등록부: id → { name, cols, rows() }
  const BAD = "var(--bad)";
  try { const r = localStorage.getItem("moRange"); if (r != null && ["90", "365", "1095", "0"].includes(r)) A.range = +r; A.log = localStorage.getItem("moLog") !== "lin"; A.ev = localStorage.getItem("moEv") !== "0"; } catch {}
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const sg = (v, n = 1, u = "%") => v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + v.toFixed(n) + u;
  const cls = (v) => v == null || !isFinite(v) ? "" : v >= 0 ? "up" : "down";
  const median = (a) => a.length ? d3.median(a) : null;
  const lastOf = (rows, k) => { for (let i = rows.length - 1; i >= 0; i--) if (rows[i][k] != null) return rows[i]; return null; };

  /* ── 일별 표 만들기: 날짜 d의 값 = d일(UTC) 마감 값, 오늘은 실시간 값 ── */
  function build() {
    const H = A.hist; if (!H || !H.usd) return;
    const t0 = utc0(H.start), p = H.usd.slice(), mv = H.mvrv ? H.mvrv.slice() : [];
    let last = t0 + (p.length - 1) * DAY;
    const push = (tc, v) => { while (last + DAY < tc) { p.push(p[p.length - 1]); last += DAY; } p.push(v); last = tc; };
    const s = st.data.series; // series의 날짜 d 값은 d일 0시 값 = 전날 마감
    if (s) for (const r of s.rows) { const tc = utc0(r.date) - DAY; if (tc > last && r.b_usd != null) push(tc, +r.b_usd); }
    const today = utc0(iso(Date.now())), nowP = st.usd || (s && +(s.rows[s.rows.length - 1].b_usd_now || 0)) || null;
    if (nowP && today > last) push(today, nowP); else if (nowP && today === last) p[p.length - 1] = nowP;
    const n = p.length, t = new Array(n), lr = new Array(n).fill(0), rv30 = new Array(n).fill(null), rv90 = new Array(n).fill(null), ma200 = new Array(n).fill(null), dd = new Array(n), ath = new Array(n), vol = new Array(n).fill(null), slope = new Array(n).fill(null);
    let s1 = 0, s2 = 0, sp = 0, hi = 0; const c1 = [0], c2 = [0];
    for (let i = 0; i < n; i++) {
      t[i] = t0 + i * DAY; if (i) lr[i] = Math.log(p[i] / p[i - 1]);
      s1 += lr[i]; s2 += lr[i] * lr[i]; c1.push(s1); c2.push(s2);
      const sd = (w) => { if (i < w) return null; const a = c1[i + 1] - c1[i + 1 - w], b = c2[i + 1] - c2[i + 1 - w]; return Math.sqrt(Math.max(0, (b - a * a / w) / (w - 1))); };
      const a30 = sd(30), a90 = sd(90), a89 = sd(89);
      if (a30 != null) rv30[i] = a30 * Math.sqrt(365) * 100; if (a90 != null) rv90[i] = a90 * Math.sqrt(365) * 100; if (a89 != null) vol[i] = a89;
      sp += p[i]; if (i >= 200) sp -= p[i - 200]; if (i >= 199) ma200[i] = sp / 200;
      if (p[i] > hi) hi = p[i]; ath[i] = hi; dd[i] = p[i] / hi - 1;
      if (i >= 29) { let sx = 0, ym = 0; for (let k = 0; k < 30; k++) ym += Math.log(p[i - 29 + k]); ym /= 30; for (let k = 0; k < 30; k++) sx += (k - 14.5) * (Math.log(p[i - 29 + k]) - ym); slope[i] = sx / 2247.5; }
    }
    const mood = new Array(n).fill(null);
    if (H.mood) { const m0 = Math.round((utc0(H.mood0) - t0) / DAY); H.mood.forEach((v, k) => { if (m0 + k >= 0 && m0 + k < n) mood[m0 + k] = v; }); }
    if (s) for (const r of s.rows) { const i = Math.round((utc0(r.date) - t0) / DAY); if (i >= 0 && i < n && r.mood != null) mood[i] = +r.mood; }
    A.T = { t0, n, t, p, mv, lr, rv30, rv90, ma200, dd, ath, vol, slope, mood };
    A.dm = new Map(((A.daily && A.daily.rows) || []).map((r) => [r.d, r]));
  }
  const i0 = () => { const T = A.T; return A.range ? Math.max(0, T.n - A.range) : 0; };
  const idxOf = (d) => Math.round((utc0(d) - A.T.t0) / DAY);
  const priceOn = (d) => { if (!A.T) return null; const i = Math.min(A.T.n - 1, idxOf(d)); return i >= 0 ? A.T.p[i] : null; };
  const rankIn = (arr, a, b, v) => { let n = 0, k = 0; for (let i = a; i <= b; i++) if (arr[i] != null) { n++; if (arr[i] <= v) k++; } return n ? k / n * 100 : null; };
  // 주말·휴일을 앞 값으로 메운 값(환율·거시 지표)
  const filled = (key) => { const T = A.T, out = new Array(T.n).fill(null); let v = null; const rows = (A.daily && A.daily.rows) || []; let j = 0; for (let i = 0; i < T.n; i++) { const d = iso(T.t[i]); while (j < rows.length && rows[j].d <= d) { if (rows[j][key] != null) v = rows[j][key]; j++; } out[i] = v; } return out; };

  /* ── 그래프 한 장 그리기(선·면·막대, 오른쪽 축, 일정 선, 마우스 값) ── */
  const logTicks = (lo, hi) => { const out = []; for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const m of [1, 2, 5]) { const v = m * 10 ** e; if (v >= lo && v <= hi) out.push(v); } if (out.length > 7) return out.filter((v) => /^1/.test(String(v))); return out.length >= 2 ? out : d3.ticks(lo, hi, 4); };
  function plot(id, H, label, rows, ser, o = {}) {
    const box = $(id); if (!box) return; box.replaceChildren(); box.style.minHeight = H + "px";
    const okRows = rows && rows.filter((r) => ser.some((s) => r[s.k] != null && isFinite(r[s.k])));
    if (!okRows || okRows.length < 2) { box.append(el("p", "empty", o.empty || "아직 쌓인 자료가 적어 그릴 수 없습니다.")); return; }
    const W = Math.max(280, box.clientWidth || 600), B = 24, T = o.top == null ? 14 : o.top;
    const svg = d3.select(box).append("svg").attr("width", "100%").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img").attr("aria-label", label);
    const ext = (ss) => { let lo = Infinity, hi = -Infinity; for (const s of ss) for (const r of rows) for (const k of [s.k, s.k2]) { if (!k) continue; const v = r[k]; if (v == null || !isFinite(v)) continue; if (v < lo) lo = v; if (v > hi) hi = v; } if (ss.some((s) => s.bar || s.zero) && isFinite(lo)) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); } return [lo, hi]; };
    const mk = (ss, dom, log) => { let [lo, hi] = dom || ext(ss); if (!isFinite(lo)) return null; if (lo === hi) { lo -= 1; hi += 1; } if (log && lo > 0) return d3.scaleLog().domain(dom || [lo * 0.96, hi * 1.04]).range([H - B, T]).clamp(false); if (dom) return d3.scaleLinear().domain(dom).range([H - B, T]); const pad = (hi - lo) * 0.07; return d3.scaleLinear().domain([lo >= 0 ? Math.max(0, lo - pad) : lo - pad, hi <= 0 ? Math.min(0, hi + pad) : hi + pad]).nice(o.ticks || 5).range([H - B, T]); };
    const left = ser.filter((s) => !s.r), right = ser.filter((s) => s.r);
    const y = mk(left, o.domain, o.log), yr = right.length ? mk(right, o.rdomain, o.rlog) : null; if (!y) return;
    const tk = (sc, log) => log ? logTicks(sc.domain()[0], sc.domain()[1]) : sc.ticks(o.ticks || 5), fmt = o.fmt || f0, rfmt = o.rfmt || f0;
    const yt = tk(y, o.log && y.domain()[0] > 0), yrt = yr ? tk(yr, o.rlog) : [];
    const L = MO.widest(svg, yt.map(fmt)) + 12, R = yr ? MO.widest(svg, yrt.map(rfmt)) + 12 : 26;
    const padX = ser.some((s) => s.bar) ? 0.7 * DAY : 0, x = d3.scaleUtc().domain([+rows[0].t - padX, +rows[rows.length - 1].t + padX]).range([L, W - R]);
    svg.append("g").attr("class", "gr").attr("transform", `translate(${L},0)`).call(d3.axisLeft(y).tickValues(yt).tickSize(-(W - L - R)).tickFormat(""));
    svg.append("g").attr("class", "ax").attr("transform", `translate(${L},0)`).call(d3.axisLeft(y).tickValues(yt).tickFormat(fmt).tickSizeOuter(0));
    if (yr) svg.append("g").attr("class", "ax").attr("transform", `translate(${W - R},0)`).call(d3.axisRight(yr).tickValues(yrt).tickFormat(rfmt).tickSizeOuter(0));
    const span = (rows[rows.length - 1].t - rows[0].t) / DAY, xf = span > 800 ? "%Y" : span > 150 ? "%y/%m" : "%m/%d";
    svg.append("g").attr("class", "ax").attr("transform", `translate(0,${H - B})`).call(d3.axisBottom(x).ticks(Math.max(3, Math.floor((W - L - R) / 72))).tickFormat(d3.utcFormat(xf)).tickSizeOuter(0));
    const cid = "c" + id; svg.append("clipPath").attr("id", cid).append("rect").attr("x", L).attr("y", T - 4).attr("width", W - L - R).attr("height", H - B - T + 4);
    const g = svg.append("g").attr("clip-path", `url(#${cid})`);
    if (o.ev && A.ev && span <= 420) for (const e of A.evRows) { const tt = utc0(e.d); if (tt < +rows[0].t || tt > +rows[rows.length - 1].t) continue; g.append("line").attr("x1", x(tt)).attr("x2", x(tt)).attr("y1", T).attr("y2", H - B).style("stroke", e.c).style("opacity", e.k === "opt" ? 0.28 : 0.5).attr("stroke-dasharray", e.k === "opt" ? "1 3" : "2 3").append("title").text(e.d + " " + e.t); }
    const bw = Math.max(1, Math.min(14, (W - L - R) / Math.max(20, span + 1) * 0.72));
    for (const s of ser) {
      const sc = s.r ? yr : y, def = (r) => r[s.k] != null && isFinite(r[s.k]);
      if (s.bar) { const z = sc(0); g.append("g").selectAll("rect").data(rows.filter(def)).join("rect").attr("x", (r) => x(r.t) - bw / 2).attr("width", bw).attr("y", (r) => Math.min(z, sc(r[s.k]))).attr("height", (r) => Math.max(0.6, Math.abs(sc(r[s.k]) - z))).style("fill", (r) => s.sign ? (r[s.k] >= 0 ? C.acc : BAD) : s.color).style("opacity", s.op == null ? 0.85 : s.op); continue; }
      if (s.k2) { g.append("path").datum(rows.filter((r) => def(r) && r[s.k2] != null)).attr("d", d3.area().x((r) => x(r.t)).y0((r) => sc(r[s.k])).y1((r) => sc(r[s.k2]))).style("fill", s.color).style("opacity", s.op == null ? 0.2 : s.op); continue; }
      if (s.area) g.append("path").datum(rows.filter(def)).attr("d", d3.area().x((r) => x(r.t)).y0(sc(s.zero ? 0 : sc.domain()[0])).y1((r) => sc(r[s.k]))).style("fill", s.color).style("opacity", 0.12);
      const ln = d3.line().defined(s.gap ? def : () => true).x((r) => x(r.t)).y((r) => sc(r[s.k]));
      g.append("path").datum(s.gap ? rows : rows.filter(def)).attr("d", ln).style("fill", "none").style("stroke", s.color).attr("stroke-width", s.w || 1.6).attr("stroke-dasharray", s.dash || null).style("opacity", s.op == null ? 1 : s.op);
    }
    for (const h of o.h || []) { if (h.v == null) continue; const yy = (h.r ? yr : y)(h.v); svg.append("line").attr("x1", L).attr("x2", W - R).attr("y1", yy).attr("y2", yy).style("stroke", h.color || C.fg2).attr("stroke-dasharray", h.dash || "2 4").style("opacity", 0.8); if (h.name) svg.append("text").attr("x", L + 6).attr("y", yy - 4).style("fill", h.color || C.fg2).text(h.name); }
    const lp = o.dot && lastOf(rows, o.dot.k); if (lp) svg.append("circle").attr("cx", x(lp.t)).attr("cy", y(lp[o.dot.k])).attr("r", 4).style("fill", o.dot.color || C.acc);
    // 마우스(손가락)를 올리면 그날 값
    const tip = d3.select(box).append("div").attr("class", "tip").style("display", "none");
    const vl = svg.append("line").attr("y1", T).attr("y2", H - B).style("stroke", C.fg2).attr("stroke-dasharray", "2 3").style("display", "none");
    const bis = d3.bisector((r) => r.t).center, show = o.tip || ((r) => ser.filter((s) => !s.k2 && r[s.k] != null).map((s) => s.name + " " + (s.fmt || (s.r ? rfmt : fmt))(r[s.k])).join(" · "));
    svg.append("rect").attr("x", L).attr("y", 0).attr("width", W - L - R).attr("height", H - B).style("fill", "transparent")
      .on("pointermove", (ev) => { const r = rows[Math.max(0, Math.min(rows.length - 1, bis(rows, x.invert(d3.pointer(ev)[0]))))]; vl.style("display", null).attr("x1", x(r.t)).attr("x2", x(r.t)); tip.style("display", null).text(iso(r.t) + "  " + show(r)); const px = x(r.t) / W * box.clientWidth, tw = tip.node().offsetWidth; tip.style("left", Math.max(0, Math.min(px + 12, box.clientWidth - tw - 4)) + "px").style("top", "4px"); })
      .on("pointerleave", () => { tip.style("display", "none"); vl.style("display", "none"); });
  }
  const kv = (id, items) => { const dl = $(id); if (!dl) return; dl.replaceChildren(); for (const [k, v, c, tip] of items) { const dt = el("dt", "", k), dd = el("dd", c || "", v); if (tip) dt.title = tip; dl.append(dt, dd); } };
  const setTxt = (id, t, c) => { const e = $(id); if (!e) return; e.textContent = t; if (c != null) e.className = c; };

  /* ── 1. 긴 흐름 + 변동성·낙폭 ── */
  function drawLong() {
    const T = A.T, a = i0(), n = T.n, rows = [];
    for (let i = a; i < n; i++) rows.push({ t: new Date(T.t[i]), p: T.p[i], ma: T.ma200[i], dd: T.dd[i] * 100, rv: T.rv30[i] });
    plot("lg-chart", 300, "지표 B 일별 값과 200일 평균", rows, [{ k: "ma", name: "200일 평균", color: C.fg2, dash: "4 3", w: 1.2 }, { k: "p", name: "값", color: C.acc, w: 2 }], { log: A.log, ev: true, dot: { k: "p" } });
    plot("dd-chart", 96, "고점 대비 낙폭", rows, [{ k: "dd", name: "고점 대비", color: BAD, area: true, zero: true, w: 1.2, fmt: (v) => v.toFixed(1) + "%" }], { fmt: (v) => v.toFixed(0) + "%", ticks: 3, top: 6 });
    const ret = (T.p[n - 1] / T.p[a] - 1) * 100; setTxt("lg-tag", iso(T.t[a]) + "부터 " + sg(ret));
    X.long = { name: "긴흐름", cols: ["date", "close_usd", "ma200", "drawdown_pct", "rv30_annual_pct"], rows: () => rows.map((r) => [iso(r.t), r.p, r.ma == null ? "" : Math.round(r.ma), r.dd.toFixed(2), r.rv == null ? "" : r.rv.toFixed(2)]) };
    // 요약 값
    const L = n - 1, lo = d3.min(T.p.slice(a)), hi = d3.max(T.p.slice(a)), y1 = Math.max(0, n - 365), dvRow = lastOf((A.daily && A.daily.rows) || [], "dv");
    let ai = L; while (ai > 0 && T.p[ai] < T.ath[L]) ai--;
    let mdd = 0; // 기간 안 최대 낙폭
    { let pk = T.p[a]; for (let i = a; i < n; i++) { if (T.p[i] > pk) pk = T.p[i]; mdd = Math.min(mdd, T.p[i] / pk - 1); } }
    const rvP = rankIn(T.rv30, y1, L, T.rv30[L]), rvA = rankIn(T.rv30, 0, L, T.rv30[L]);
    kv("vs-kv", [
      ["30일 실현 변동성(연율)", T.rv30[L] == null ? "—" : T.rv30[L].toFixed(1) + "%", "", "최근 30일 하루 수익률의 표준편차 × √365"],
      ["  └ 1년 안 백분위", rvP == null ? "—" : rvP.toFixed(0) + "%", "", "최근 1년 가운데 지금보다 낮았던 날의 비율"],
      ["  └ 2013년부터 백분위", rvA == null ? "—" : rvA.toFixed(0) + "%"],
      ["90일 실현 변동성(연율)", T.rv90[L] == null ? "—" : T.rv90[L].toFixed(1) + "%"],
      ["옵션 내재 변동성(DVOL)", dvRow ? dvRow.dv.toFixed(1) + "%" : "—", "", "Deribit DVOL — 옵션 값에 들어 있는 앞으로 30일 변동성(연율)"],
      ["  └ 내재 − 실현", dvRow && T.rv30[L] != null ? sg(dvRow.dv - T.rv30[L], 1, "%p") : "—"],
      ["사상 고점 대비", sg(T.dd[L] * 100), "down"],
      ["  └ 고점", f0(T.ath[L]) + " · " + iso(T.t[ai])],
      ["기간 안 위치(저↔고)", ((T.p[L] - lo) / (hi - lo || 1) * 100).toFixed(0) + "%", "", "고른 기간의 가장 낮은 값을 0%, 가장 높은 값을 100%로 봤을 때 지금 자리"],
      ["기간 안 최대 낙폭", sg(mdd * 100), "down"],
      ["200일 평균 대비", T.ma200[L] == null ? "—" : sg((T.p[L] / T.ma200[L] - 1) * 100), cls(T.p[L] - (T.ma200[L] || 0))],
    ]);
    setTxt("vs-tag", A.range ? "최근 " + (A.range === 90 ? "90일" : A.range === 365 ? "1년" : "3년") : "2013년부터");
    if (T.rv30[L] != null) { setTxt("t-rv", T.rv30[L].toFixed(1) + "%"); setTxt("t-rvs", "1년 백분위 " + (rvP == null ? "—" : rvP.toFixed(0) + "%") + (dvRow ? " · 내재 " + dvRow.dv.toFixed(1) + "%" : "")); }
  }

  /* ── 2. 실현·내재 변동성 ── */
  function drawVol() {
    const T = A.T, rows = []; for (let i = i0(); i < T.n; i++) { const d = A.dm.get(iso(T.t[i])); rows.push({ t: new Date(T.t[i]), rv30: T.rv30[i], rv90: T.rv90[i], dv: d && d.dv != null ? d.dv : null }); }
    const f = (v) => v.toFixed(0) + "%", f1 = (v) => v.toFixed(1) + "%";
    plot("vol-chart", 220, "실현 변동성과 옵션 내재 변동성", rows, [{ k: "rv90", name: "실현 90일", color: C.fg2, w: 1.1, fmt: f1 }, { k: "rv30", name: "실현 30일", color: C.acc, w: 1.8, fmt: f1 }, { k: "dv", name: "내재(DVOL)", color: C.warn, w: 1.6, fmt: f1 }], { fmt: f, ev: true });
    const lr = lastOf(rows, "rv30"), ld = lastOf(rows, "dv"); setTxt("vol-tag", lr && ld ? "내재 − 실현 " + sg(ld.dv - lr.rv30, 1, "%p") : "연율 %");
    X.vol = { name: "변동성", cols: ["date", "rv30_annual_pct", "rv90_annual_pct", "dvol_pct"], rows: () => rows.map((r) => [iso(r.t), r.rv30 == null ? "" : r.rv30.toFixed(2), r.rv90 == null ? "" : r.rv90.toFixed(2), r.dv == null ? "" : r.dv]) };
  }

  /* ── 3. 국내 프리미엄(업비트 원화 ÷ (바이낸스 USDT × 원/달러) − 1) ── */
  async function loadPrem(n = 0) {
    try {
      const j = (r) => r.ok ? r.json() : Promise.reject(r.status);
      const [up, bn] = await Promise.all([fetch("https://api.upbit.com/v1/candles/days?market=KRW-BTC&count=200").then(j), fetch(MO.BIN + "/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=220").then(j)]);
      const u = new Map(bn.map((r) => [iso(r[0]), +r[4]])), fx = filled("fx"), m = new Map();
      for (const c of up) { const d = (c.candle_date_time_utc || "").slice(0, 10), us = u.get(d), i = idxOf(d), f = i >= 0 && i < A.T.n ? fx[i] : null; if (us && f) m.set(d, (c.trade_price / (us * f) - 1) * 100); }
      A.prem = m; drawPrem();
    } catch (e) { if (n < 3) setTimeout(() => loadPrem(n + 1), 2500 * (n + 1)); /* 끝내 못 받으면 저장소에 쌓인 값만 씀 */ }
  }
  function drawPrem() {
    const T = A.T, rows = []; for (let i = i0(); i < T.n; i++) { const d = iso(T.t[i]), a = A.prem && A.prem.get(d), b = A.dm.get(d); const v = a != null ? a : b && b.kp != null ? b.kp : null; if (v != null) rows.push({ t: new Date(T.t[i]), v }); }
    const mean = rows.length ? d3.mean(rows, (r) => r.v) : null, f = (v) => v.toFixed(1) + "%";
    plot("kp-chart", 220, "국내 프리미엄 일별", rows, [{ k: "v", name: "프리미엄", color: C.acc2, area: true, zero: true, w: 1.7, fmt: (v) => sg(v, 2) }], { fmt: f, ev: false, h: [{ v: 0, color: C.fg3, dash: "0" }, { v: mean, name: mean == null ? "" : "평균 " + sg(mean, 2), color: C.warn }], dot: { k: "v", color: C.acc2 } });
    const l = rows[rows.length - 1]; setTxt("kp-tag", l ? "최근 " + sg(l.v, 2) + " · " + rows.length + "일" : "—");
    X.prem = { name: "국내프리미엄", cols: ["date", "premium_pct"], rows: () => rows.map((r) => [iso(r.t), r.v.toFixed(3)]) };
  }

  /* ── 4. 예측 되짚어 보기: 화면의 추세 연장·변동성 띠를 지난 날짜마다 똑같이 그어 보고 실제 값과 맞댐 ── */
  function drawBack() {
    const T = A.T, n = T.n, L = n - 1, yr = iso(T.t[L]).slice(0, 4), ye = utc0(yr + "-12-31"), ys = Math.max(89, idxOf(yr + "-01-01")), rows = [];
    for (let i = ys; i < n; i++) { const days = Math.max(0, (ye - T.t[i]) / DAY), s = T.vol[i] * Math.sqrt(days); rows.push({ t: new Date(T.t[i]), p: T.p[i], tr: T.p[i] * Math.exp(T.slope[i] * days), lo: T.p[i] * Math.exp(-s), hi: T.p[i] * Math.exp(s) }); }
    const pl = d3.min(rows, (r) => r.p), ph = d3.max(rows, (r) => r.p);
    plot("bt-chart", 280, "올해 날마다 그은 연말 추정값과 실제 값", rows, [{ k: "lo", k2: "hi", name: "그날의 68% 띠", color: C.acc2, op: 0.22 }, { k: "tr", name: "그날 그은 연말 추세값", color: C.warn, w: 1.5, dash: "5 4" }, { k: "p", name: "실제", color: C.acc, w: 2 }], { log: true, domain: [pl * 0.45, ph * 2.6], ev: false, dot: { k: "p" }, tip: (r) => "실제 " + f0(r.p) + " · 그날 추세값 " + f0(r.tr) + " · 68% " + f0(r.lo) + "~" + f0(r.hi) });
    X.back = { name: "연말추정_되짚기", cols: ["date", "close_usd", "yearend_trend", "band68_low", "band68_high"], rows: () => rows.map((r) => [iso(r.t), r.p, Math.round(r.tr), Math.round(r.lo), Math.round(r.hi)]) };
    const a = Math.max(89, i0()), tb = $("bt-rows"); tb.replaceChildren(); const out = [];
    for (const h of [7, 30, 90]) {
      let m = 0, in68 = 0, in95 = 0, dir = 0; const eT = [], eN = [];
      for (let i = a; i + h <= L; i++) { const act = T.p[i + h], s = T.vol[i] * Math.sqrt(h), mv = Math.abs(Math.log(act / T.p[i])); m++; if (mv <= s) in68++; if (mv <= 1.96 * s) in95++; eT.push(Math.abs(T.p[i] * Math.exp(T.slope[i] * h) / act - 1) * 100); eN.push(Math.abs(T.p[i] / act - 1) * 100); if ((T.slope[i] >= 0) === (act >= T.p[i])) dir++; }
      const r = { h, m, c68: m ? in68 / m * 100 : null, c95: m ? in95 / m * 100 : null, eT: median(eT), eN: median(eN), dir: m ? dir / m * 100 : null }; out.push(r);
      const tr = el("tr"), c = (t, k) => { const td = el("td", k || "n", t); return td; }, p0 = (v) => v == null ? "—" : v.toFixed(0) + "%", p1 = (v) => v == null ? "—" : v.toFixed(1) + "%";
      tr.append(c(h + "일 뒤", "x"), c(m ? f0(m) : "—"), c(p0(r.c68)), c(p0(r.c95)), c(p1(r.eT)), c(p1(r.eN)), c(p0(r.dir))); tb.appendChild(tr);
    }
    setTxt("bt-tag", (A.range ? iso(T.t[a]) + "부터" : "2013년부터") + " 날마다");
    X.backtbl = { name: "예측_적중", cols: ["horizon_days", "samples", "band68_hit_pct", "band95_hit_pct", "trend_median_abs_err_pct", "nochange_median_abs_err_pct", "direction_hit_pct"], rows: () => out.map((r) => [r.h, r.m, ...[r.c68, r.c95, r.eT, r.eN, r.dir].map((v) => v == null ? "" : v.toFixed(2))]) };
  }

  /* ── 5. 파생: 펀딩비·미결제약정·선물-현물 차이·만기별 선물 ── */
  async function liveDeriv() {
    const j = (r) => r.ok ? r.json() : Promise.reject(r.status), FAPI = "https://fapi.binance.com";
    let v = null;
    try {
      const [pi, oi, ls] = await Promise.all([fetch(FAPI + "/fapi/v1/premiumIndex?symbol=BTCUSDT").then(j), fetch(FAPI + "/fapi/v1/openInterest?symbol=BTCUSDT").then(j), fetch(FAPI + "/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=5m&limit=1").then(j).catch(() => null)]);
      v = { src: "바이낸스 무기한", fr: +pi.lastFundingRate * 100, bs: (+pi.markPrice / +pi.indexPrice - 1) * 100, oiBtc: +oi.openInterest, oiUsd: +oi.openInterest * +pi.markPrice, next: +pi.nextFundingTime, long: ls && ls[0] ? +ls[0].longAccount * 100 : null };
    } catch (e) {
      try { const OK = "https://www.okx.com/api/v5", [fr, oi] = await Promise.all([fetch(OK + "/public/funding-rate?instId=BTC-USDT-SWAP").then(j), fetch(OK + "/public/open-interest?instType=SWAP&instId=BTC-USDT-SWAP").then(j)]); v = { src: "OKX 무기한", fr: +fr.data[0].fundingRate * 100, bs: null, oiBtc: +oi.data[0].oiCcy, oiUsd: +oi.data[0].oiUsd, next: +fr.data[0].fundingTime, long: null }; } catch (e2) {}
    }
    if (!v) return; A.live = v;
    setTxt("dv-fr", sg(v.fr, 4), "v " + cls(v.fr)); setTxt("dv-frs", "연율 " + sg(v.fr * 3 * 365, 1) + (v.next ? " · 다음 정산 " + new Date(v.next).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false }) : ""));
    setTxt("dv-oi", (v.oiUsd / 1e9).toFixed(2) + "B"); setTxt("dv-ois", f0(v.oiBtc) + "개 · " + v.src);
    setTxt("dv-bs", v.bs == null ? "—" : sg(v.bs, 3), "v " + cls(v.bs)); setTxt("dv-ls", v.long == null ? "—" : v.long.toFixed(1) + "%"); setTxt("dv-lss", v.long == null ? "받지 못함" : "숏 " + (100 - v.long).toFixed(1) + "% · 계좌 수 기준");
    setTxt("t-fr", sg(v.fr, 4), "v " + cls(v.fr)); setTxt("t-frs", "8시간 · 연율 " + sg(v.fr * 3 * 365, 1));
  }
  async function loadBinFr() {
    try { const a = await fetch("https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=1000").then((r) => r.ok ? r.json() : Promise.reject(r.status)); const by = new Map(); for (const x of a) { const d = iso(x.fundingTime); (by.get(d) || by.set(d, []).get(d)).push(+x.fundingRate * 100); } A.binFr = new Map([...by].map(([d, v]) => [d, d3.mean(v)])); drawDeriv(); } catch (e) {}
  }
  function drawDeriv() {
    const T = A.T, rows = [], oi = []; let nb = 0, no = 0;
    for (let i = i0(); i < T.n; i++) { const d = iso(T.t[i]), b = A.binFr && A.binFr.get(d), o = A.dm.get(d), t = new Date(T.t[i]); const v = b != null ? b : o && o.fr != null ? o.fr : null; if (b != null) nb++; else if (v != null) no++; if (v != null) rows.push({ t, v }); if (o && o.oi != null) oi.push({ t, v: o.oi, p: T.p[i] }); }
    const f = (v) => v.toFixed(3) + "%";
    plot("fr-chart", 200, "무기한 선물 펀딩비 하루 평균", rows, [{ k: "v", name: "펀딩비(8시간)", bar: true, sign: true, fmt: (v) => sg(v, 4) + " (연율 " + sg(v * 1095, 1) + ")" }], { fmt: f, ev: true, ticks: 4 });
    setTxt("fr-tag", rows.length ? (nb ? "바이낸스" : "") + (nb && no ? "+" : "") + (no ? "OKX" : "") + " · " + rows.length + "일" : "—");
    plot("oi-chart", 200, "미결제약정과 값", oi, [{ k: "p", name: "값", color: C.fg2, w: 1.1, r: true, fmt: f0 }, { k: "v", name: "미결제약정", color: C.acc2, area: true, w: 1.8, fmt: (v) => v.toFixed(2) + "B" }], { fmt: (v) => v.toFixed(1) + "B", rfmt: (v) => f0(v / 1000) + "k", ev: true, ticks: 4 });
    X.fund = { name: "펀딩비", cols: ["date", "funding_8h_pct_daily_mean", "annualized_pct"], rows: () => rows.map((r) => [iso(r.t), r.v.toFixed(5), (r.v * 1095).toFixed(2)]) };
    X.oi = { name: "미결제약정", cols: ["date", "open_interest_usd_bn", "close_usd"], rows: () => oi.map((r) => [iso(r.t), r.v, r.p]) };
    const tb = $("term-rows"); if (!tb) return; tb.replaceChildren(); const term = (A.deriv && A.deriv.term) || [];
    for (const t of term.filter((t) => t.days >= 6)) { const tr = el("tr"); tr.append(el("td", "", t.exp), el("td", "n", t.days.toFixed(0) + "일"), el("td", "n", f0(t.mark)), el("td", "n " + cls(t.prem), sg(t.prem, 2)), el("td", "n " + cls(t.ann), sg(t.ann, 1))); tb.appendChild(tr); }
    setTxt("term-at", term.length ? "Deribit · " + new Date(A.deriv.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "받지 못함");
    X.term = { name: "만기별선물", cols: ["expiry", "days_left", "futures_price", "premium_pct", "annualized_pct"], rows: () => term.map((t) => [t.exp, t.days, t.mark, t.prem, t.ann]) };
  }

  /* ── 6. 거시 겹쳐 보기 + 상관 ── */
  function drawMacro() {
    const T = A.T, K = [["ndq", "나스닥", C.acc2], ["gold", "금", C.warn], ["dxy", "달러지수", C.vio]], F = Object.fromEntries(K.map(([k]) => [k, filled(k)]));
    let a = i0(); while (a < T.n && K.some(([k]) => F[k][a] == null)) a++;
    const rows = []; if (a < T.n - 1) for (let i = a; i < T.n; i++) { const r = { t: new Date(T.t[i]), b: T.p[i] / T.p[a] * 100 }; for (const [k] of K) r[k] = F[k][i] / F[k][a] * 100; rows.push(r); }
    const f1 = (v) => v.toFixed(1);
    plot("mc-chart", 280, "지표 B와 나스닥·금·달러지수(시작일 = 100)", rows, [...K.map(([k, name, color]) => ({ k, name, color, w: 1.4, fmt: f1 })), { k: "b", name: "지표 B", color: C.acc, w: 2.1, fmt: f1 }], { fmt: f0, ev: true, h: [{ v: 100, color: C.fg3 }] });
    setTxt("mc-tag", rows.length ? iso(rows[0].t) + " = 100" : "—");
    X.macro = { name: "거시_겹쳐보기", cols: ["date", "b_index", "nasdaq_index", "gold_index", "dxy_index"], rows: () => rows.map((r) => [iso(r.t), r.b.toFixed(2), r.ndq.toFixed(2), r.gold.toFixed(2), r.dxy.toFixed(2)]) };
    // 상관: 미국 장이 열린 날끼리의 하루 변화율
    const days = ((A.daily && A.daily.rows) || []).filter((r) => r.ndq != null && idxOf(r.d) >= 0 && idxOf(r.d) < T.n).map((r) => ({ ...r, b: T.p[idxOf(r.d)] }));
    const fx = filled("fx"); for (const r of days) r.fxv = fx[idxOf(r.d)];
    const chg = (k, diff) => days.map((r, i) => i && r[k] != null && days[i - 1][k] != null ? (diff ? r[k] - days[i - 1][k] : Math.log(r[k] / days[i - 1][k])) : null);
    const rb = chg("b"), corr = (x, w) => { const a = [], b = []; for (let i = days.length - 1; i >= 1 && a.length < w; i--) if (x[i] != null && rb[i] != null) { a.push(x[i]); b.push(rb[i]); } if (a.length < Math.min(w, 20)) return null; const ma = d3.mean(a), mb = d3.mean(b); let sab = 0, sa = 0, sb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sa && sb ? sab / Math.sqrt(sa * sb) : null; };
    const tb = $("mc-rows"); tb.replaceChildren(); const out = [];
    for (const [k, name, diff] of [["ndq", "나스닥"], ["gold", "금"], ["dxy", "달러지수"], ["y10", "미 10년물 금리", true], ["fxv", "원/달러"]]) {
      const x = chg(k, diff), c30 = corr(x, 30), c90 = corr(x, 90), lv = lastOf(days, k), tr = el("tr"), cf = (v) => v == null ? "—" : (v > 0 ? "+" : "") + v.toFixed(2);
      tr.append(el("td", "", name), el("td", "n", lv ? (k === "y10" ? lv[k].toFixed(2) + "%" : f0(lv[k])) : "—"), el("td", "n " + cls(c30), cf(c30)), el("td", "n " + cls(c90), cf(c90))); tb.appendChild(tr); out.push([name, lv ? lv[k] : "", c30 == null ? "" : c30.toFixed(3), c90 == null ? "" : c90.toFixed(3)]);
    }
    X.corr = { name: "상관계수", cols: ["asset", "last", "corr_30d", "corr_90d"], rows: () => out };
  }

  /* ── 7. 기사 분위기·시장 심리 ── */
  function drawTone() {
    const T = A.T, rows = []; for (let i = i0(); i < T.n; i++) { const d = A.dm.get(iso(T.t[i])), nn = d ? (d.tp || 0) + (d.tu || 0) + (d.tn || 0) : 0; rows.push({ t: new Date(T.t[i]), mood: T.mood[i], p: T.p[i], ti: nn >= 5 ? ((d.tp || 0) - (d.tn || 0)) / nn * 100 : null, n: nn, tp: d ? d.tp || 0 : 0, tn: d ? d.tn || 0 : 0 }); }
    plot("tn-chart", 210, "시장 심리 지수와 값", rows, [{ k: "p", name: "값", color: C.fg2, w: 1.1, r: true, fmt: f0 }, { k: "mood", name: "시장 심리", color: C.warn, w: 1.8, fmt: (v) => v.toFixed(0) }], { domain: [0, 100], fmt: f0, rlog: true, rfmt: (v) => f0(v / 1000) + "k", ev: true, ticks: 4, h: [{ v: 25, color: C.fg3 }, { v: 75, color: C.fg3 }] });
    const tr = rows.filter((r) => r.ti != null), t0 = tr.length ? tr[0].t : null, sub = t0 ? rows.filter((r) => r.t >= t0) : [];
    plot("tn2-chart", 110, "기사 분위기 지수(긍정 − 부정 비중)", sub.length >= 2 ? sub : [], [{ k: "ti", name: "기사 분위기", bar: true, sign: true, fmt: (v) => sg(v, 0, "") }], { domain: [-100, 100], fmt: (v) => (v > 0 ? "+" : "") + v, ticks: 3, top: 6, empty: "기사 분위기 기록은 이제 쌓기 시작했습니다(이틀치부터 그림).", tip: (r) => r.ti == null ? "기사 5건 미만" : "분위기 " + sg(r.ti, 0, "") + " · 긍정 " + r.tp + " 부정 " + r.tn + " / " + r.n + "건" });
    setTxt("tn-tag", tr.length ? "분위기 기록 " + tr.length + "일" : "분위기 기록 쌓는 중");
    X.tone = { name: "심리_분위기", cols: ["date", "fear_greed", "news_tone_index", "news_pos", "news_neg", "news_total", "close_usd"], rows: () => rows.map((r) => [iso(r.t), r.mood == null ? "" : r.mood, r.ti == null ? "" : r.ti.toFixed(1), r.tp, r.tn, r.n, r.p]) };
  }

  /* ── 8. 일정 ── */
  function buildEvents() {
    const KC = { fomc: C.warn, cpi: C.acc2, opt: C.vio }, rows = ((A.events && A.events.rows) || []).map((e) => ({ ...e, c: KC[e.k] || C.fg2 }));
    const now = new Date(); // 옵션 월 만기 = 달마다 마지막 금요일 08:00 UTC(한국 17:00)
    for (let m = -13; m <= 7; m++) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + m + 1, 0)); while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() - 1); const q = [2, 5, 8, 11].includes(d.getUTCMonth()); rows.push({ d: iso(d), k: "opt", t: q ? "옵션 분기 만기" : "옵션 월 만기", n: "Deribit · 한국 17:00", c: KC.opt }); }
    A.evRows = rows.sort((a, b) => a.d.localeCompare(b.d));
  }
  function drawEvents() {
    const ul = $("ev-list"); if (!ul) return; ul.replaceChildren(); const today = iso(Date.now()), up = A.evRows.filter((e) => e.d >= today).slice(0, 9);
    for (const e of up) { const li = el("li"), dn = Math.round((utc0(e.d) - utc0(today)) / DAY), b = el("span", "dn", dn === 0 ? "오늘" : "D-" + dn), d = el("span", "dt", e.d.slice(5).replace("-", "/") + " " + "일월화수목금토"[new Date(utc0(e.d)).getUTCDay()]), t = el("span"); const dot = el("span", "dot"); dot.style.background = e.c; t.append(dot, " " + e.t); if (e.n) t.append(el("small", "", e.n)); li.append(b, d, t); ul.appendChild(li); }
    if (!up.length) ul.append(el("li", "", "등록된 일정이 없습니다."));
    setTxt("ev-at", A.events && A.events.checked ? "확인 " + A.events.checked : "");
  }

  /* ── 9. 현물 ETF 순유입 ── */
  function drawEtf() {
    const T = A.T, a = T.t[i0()], src = ((A.daily && A.daily.rows) || []).filter((r) => r.etf != null && utc0(r.d) >= a); let cum = 0; const rows = src.map((r) => ({ t: new Date(utc0(r.d)), v: r.etf, cum: (cum += r.etf) }));
    const fm = (v) => (v > 0 ? "+" : "") + f0(v);
    plot("etf-chart", 220, "현물 ETF 하루 순유입과 누적", rows, [{ k: "v", name: "하루 순유입(백만 달러)", bar: true, sign: true, fmt: fm }, { k: "cum", name: "누적", color: C.fg, w: 1.5, r: true, fmt: fm }], { fmt: fm, rfmt: fm, ev: false, ticks: 4, empty: "ETF 순유입은 표에 보이는 최근 며칠치부터 날마다 쌓습니다." });
    const l5 = rows.slice(-5), s5 = d3.sum(l5, (r) => r.v); setTxt("etf-tag", rows.length ? "최근 5거래일 " + fm(s5) + "M · " + rows.length + "일치" : "쌓는 중");
    X.etf = { name: "ETF순유입", cols: ["date", "net_flow_usd_m", "cumulative_usd_m"], rows: () => rows.map((r) => [iso(r.t), r.v, r.cum.toFixed(1)]) };
  }

  /* ── 10. 온체인: MVRV·실현가격 ── */
  function drawOnchain() {
    const T = A.T, rows = []; for (let i = i0(); i < T.n; i++) { const m = T.mv[i]; rows.push({ t: new Date(T.t[i]), p: T.p[i], rp: m ? T.p[i] / m : null, mv: m || null }); }
    plot("oc-chart", 220, "값과 실현가격", rows, [{ k: "rp", name: "실현가격", color: C.warn, w: 1.6 }, { k: "p", name: "값", color: C.acc, w: 1.9 }], { log: true, ev: false, tip: (r) => "값 " + f0(r.p) + (r.rp ? " · 실현가격 " + f0(r.rp) + " · MVRV " + r.mv.toFixed(2) : "") });
    let li = T.n - 1; while (li > 0 && !T.mv[li]) li--; const rk = rankIn(T.mv, 0, li, T.mv[li]);
    setTxt("oc-tag", T.mv[li] ? "MVRV " + T.mv[li].toFixed(2) + " · 2013년부터 백분위 " + (rk == null ? "—" : rk.toFixed(0) + "%") : "—");
    X.onchain = { name: "MVRV_실현가격", cols: ["date", "close_usd", "realized_price", "mvrv"], rows: () => rows.map((r) => [iso(r.t), r.p, r.rp == null ? "" : Math.round(r.rp), r.mv == null ? "" : r.mv]) };
  }

  /* ── 11. 스테이블코인 공급·도미넌스 ── */
  function drawStable() {
    const T = A.T, a = T.t[i0()], all = ((A.daily && A.daily.rows) || []).filter((r) => r.st != null), rows = all.filter((r) => utc0(r.d) >= a).map((r) => ({ t: new Date(utc0(r.d)), v: r.st }));
    plot("st-chart", 220, "달러 스테이블코인 공급량", rows, [{ k: "v", name: "공급량", color: C.acc, area: true, w: 1.8, fmt: (v) => v.toFixed(1) + "B" }], { fmt: (v) => f0(v) + "B", ev: false, ticks: 4 });
    const L = all[all.length - 1], back = (n) => all.length > n ? (L.st / all[all.length - 1 - n].st - 1) * 100 : null, dom = ((A.daily && A.daily.rows) || []).filter((r) => r.dom != null), dl = dom[dom.length - 1], d0 = dom[0];
    kv("st-kv", [
      ["스테이블코인 공급", L ? L.st.toFixed(1) + "B 달러" : "—", "", "달러에 맞춘 스테이블코인 유통량 합(DefiLlama)"],
      ["  └ 30일 변화", sg(back(30)), cls(back(30))], ["  └ 90일 변화", sg(back(90)), cls(back(90))], ["  └ 1년 변화", sg(back(365)), cls(back(365))],
      ["도미넌스", dl ? dl.dom.toFixed(2) + "%" : "—", "", "전체 가상자산 시가총액에서 지표 B가 차지하는 몫(CoinGecko)"],
      ["  └ 쌓은 뒤 변화", dom.length > 1 ? sg(dl.dom - d0.dom, 2, "%p") + " · " + dom.length + "일" : "오늘부터 쌓음"],
    ]);
    X.stable = { name: "스테이블코인", cols: ["date", "stablecoin_supply_usd_bn", "dominance_pct"], rows: () => all.filter((r) => utc0(r.d) >= a).map((r) => [r.d, r.st, r.dom == null ? "" : r.dom]) };
  }

  /* ── 내보내기(CSV·PNG) ── */
  function regOld() { // 원래 있던 그래프
    const s = st.data.series, cy = st.data.cycles, ol = st.data.outlook;
    X.candle = { name: "실시간봉_" + st.tf, cols: ["time", "open", "high", "low", "close"], rows: () => st.bars.map((b) => [new Date(b.t).toISOString(), b.o, b.h, b.l, b.c]) };
    if (s) { X.fx = { name: "원달러", cols: ["date", "usdkrw"], rows: () => s.rows.filter((r) => r.usdkrw != null).map((r) => [r.date, r.usdkrw]) };
      X.proj = { name: "90일_연말예측", cols: ["date", "actual_usd", "trend", "band68_low", "band68_high", "band95_low", "band95_high"], rows: () => { const pj = MO.project(s.rows); return s.rows.map((r) => [r.date, r.b_usd, "", "", "", "", ""]).concat(pj.out.slice(1).map((r) => [iso(r.t), "", ...[r.trend, r.lo68, r.hi68, r.lo95, r.hi95].map(Math.round)])); } }; }
    if (cy) X.cycles = { name: "반감기사이클", cols: ["cycle", "day", "date", "multiple"], rows: () => cy.rows.map((r) => [r.cycle, r.day, r.date, r.mult]) };
    if (ol) X.outlook = { name: "기관전망", cols: ["who", "low", "high", "horizon", "said", "price_when_said", "url"], rows: () => ol.rows.map((r) => [r.who, r.low, r.high == null ? "" : r.high, r.horizon, r.said || "", r.said ? priceOn(r.said.length === 7 ? r.said + "-15" : r.said) || "" : "", r.url]) };
  }
  const OLD = { candle: "candle", "proj-chart": "proj", "cy-chart": "cycles", "fx-chart": "fx", "ol-chart": "outlook" };
  function buttons() {
    for (const [cid, x] of Object.entries(OLD)) { const c = $(cid), sec = c && c.closest("section"); if (sec && !sec.dataset.x) sec.dataset.x = x; }
    document.querySelectorAll("section[data-x]").forEach((sec) => {
      if (sec.querySelector(".xb")) return; const ph = sec.querySelector(".ph"); if (!ph) return;
      let ctl = ph.querySelector(":scope > .ctl"); if (!ctl) { ctl = el("div", "ctl"); while (ph.children.length > 1) ctl.append(ph.children[1]); ph.append(ctl); }
      const xb = el("span", "xb"), ids = sec.dataset.x.split(" ");
      const mk = (label, title, fn) => { const b = el("button", "", label); b.type = "button"; b.title = title; b.addEventListener("click", fn); xb.append(b); };
      mk("CSV", "이 자료를 CSV 파일로 받기", () => ids.forEach((id) => csv(id)));
      if (sec.querySelector(".chart")) mk("PNG", "이 그래프를 그림 파일로 받기", () => png(sec, ids[0]));
      ctl.append(xb);
    });
  }
  const stamp = () => iso(Date.now()).replace(/-/g, "");
  function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  function csv(id) { const x = X[id]; if (!x) return; const q = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }; const body = [x.cols, ...x.rows()].map((r) => r.map(q).join(",")).join("\r\n"); save(new Blob(["﻿" + body], { type: "text/csv;charset=utf-8" }), "market-ops_" + x.name + "_" + stamp() + ".csv"); }
  function svgImg(sv) {
    const r = sv.getBoundingClientRect(), cl = sv.cloneNode(true), src = sv.querySelectorAll("*"), dst = cl.querySelectorAll("*"), PR = ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "font-family", "font-size", "font-weight", "text-anchor", "display"];
    src.forEach((e, i) => { const cs = getComputedStyle(e); dst[i].setAttribute("style", PR.map((p) => p + ":" + cs.getPropertyValue(p)).join(";")); });
    cl.setAttribute("xmlns", "http://www.w3.org/2000/svg"); cl.setAttribute("width", r.width); cl.setAttribute("height", r.height);
    return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok({ im, w: r.width, h: r.height }); im.onerror = no; im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(cl)); });
  }
  async function png(sec, id) {
    try {
      const parts = []; for (const c of sec.querySelectorAll(".chart")) { const cv = c.querySelector("canvas"), sv = c.querySelector("svg"); if (cv) parts.push({ im: cv, w: cv.clientWidth, h: cv.clientHeight }); else if (sv) parts.push(await svgImg(sv)); }
      if (!parts.length) return; const css = getComputedStyle(document.documentElement), col = (n) => css.getPropertyValue(n).trim(), pad = 14, head = 34, W = Math.ceil(d3.max(parts, (p) => p.w)) + pad * 2, H = head + d3.sum(parts, (p) => p.h + 6) + pad + 14, k = 2;
      const cv = document.createElement("canvas"); cv.width = W * k; cv.height = H * k; const g = cv.getContext("2d"); g.scale(k, k); g.fillStyle = col("--panel"); g.fillRect(0, 0, W, H);
      g.fillStyle = col("--fg"); g.font = "600 13px " + col("--sans"); g.textBaseline = "middle"; g.fillText((sec.querySelector("h2") || {}).textContent || "", pad, head / 2 + 2);
      let y = head; for (const p of parts) { g.drawImage(p.im, pad, y, p.w, p.h); y += p.h + 6; }
      g.fillStyle = col("--fg3"); g.font = "10.5px " + col("--mono"); g.textAlign = "right"; g.fillText("Market Ops Live · " + new Date().toLocaleString("ko-KR", { hour12: false }), W - pad, H - 12);
      cv.toBlob((b) => b && save(b, "market-ops_" + ((X[id] || {}).name || id) + "_" + stamp() + ".png"), "image/png");
    } catch (e) { console.error("png", e); }
  }

  /* ── 묶어서 그리기 ── */
  const safe = (fn) => { try { fn(); } catch (e) { console.error(fn.name, e); } };
  function drawA() {
    if (!A.T) return;
    [drawLong, drawVol, drawPrem, drawBack, drawDeriv, drawMacro, drawTone, drawEvents, drawEtf, drawOnchain, drawStable, regOld, buttons].forEach(safe);
    document.querySelectorAll("#a-range button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.r === A.range ? "true" : "false"));
    document.querySelectorAll("#lg-scale button").forEach((b) => b.setAttribute("aria-pressed", (b.dataset.s === "log") === A.log ? "true" : "false"));
    const e = $("a-ev"); if (e) e.setAttribute("aria-pressed", A.ev ? "true" : "false");
  }
  async function loadA() {
    const [hist, daily, events, deriv] = await Promise.all(["hist", "daily", "events", "deriv"].map(load));
    if (hist) A.hist = hist; if (daily) A.daily = daily; if (events) A.events = events; if (deriv) A.deriv = deriv;
    if (!A.hist) { setTxt("a-sys", "긴 자료(data/hist.json)를 받지 못했습니다."); return; }
    build(); buildEvents(); drawA(); if (MO.drawOutlook) MO.drawOutlook();
    const n = A.daily ? A.daily.rows.length : 0; setTxt("a-sys", "일별 " + A.hist.start + "부터 · 쌓는 자료 " + n + "일" + (A.daily && A.daily.at ? " · 수집 " + new Date(A.daily.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false }) : ""));
    if (!A.prem && !A.premAsked) { A.premAsked = true; loadPrem(); } if (!A.binFr) loadBinFr();
  }
  window.MO2 = { priceOn, A, X, redraw: drawA, csv, png };
  document.querySelectorAll("#a-range button").forEach((b) => b.addEventListener("click", () => { A.range = +b.dataset.r; keep("moRange", String(A.range)); drawA(); }));
  document.querySelectorAll("#lg-scale button").forEach((b) => b.addEventListener("click", () => { A.log = b.dataset.s === "log"; keep("moLog", A.log ? "log" : "lin"); drawA(); }));
  { const e = $("a-ev"); if (e) e.addEventListener("click", () => { A.ev = !A.ev; keep("moEv", A.ev ? "1" : "0"); drawA(); }); }
  document.addEventListener("mo-data", () => { if (A.hist) { build(); drawA(); } });
  let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(drawA, 220); }).observe($("app"));
  loadA(); setInterval(loadA, 10 * 60000);
  liveDeriv(); setInterval(liveDeriv, 60000);
  buttons();
})();
