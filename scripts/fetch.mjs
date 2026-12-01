// 시장 자료를 받아 data/ 폴더에 JSON으로 저장 (GitHub Actions가 매시 실행, Node 20)
// series.json: 90일 일별(지표 B 달러·원화, 환율, 시장 심리) / cycles.json: 반감기 사이클 배수 / news.json: 기사 제목(분위기는 data/tone.json에서 붙임)
// daily.json: 분석용 일별 값을 계속 쌓음(파생·변동성·거시·ETF·스테이블·기사 분위기) / hist.json: 2013년부터 긴 일별 값·MVRV·심리 / deriv.json: 만기별 선물
// daily.json: 분석용 일별 값을 계속 쌓음(파생·변동성·거시·ETF·스테이블·기사 분위기) / hist.json: 2013년부터 긴 일별 값·MVRV·심리 / deriv.json: 만기별 선물
import fs from "node:fs";

const UA = { "User-Agent": "Mozilla/5.0 market-ops" };
const get = async (url, as = "json") => { const r = await fetch(url, { headers: UA, redirect: "follow" }); if (!r.ok) throw new Error(url + " " + r.status); return as === "json" ? r.json() : r.text(); };
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const now = new Date();
const fail = [];
// soft = 깃허브 서버 주소가 자주 막히는 출처(403·429). 「실패」가 아니라 「건너뜀」으로 따로 적음
const soft = [];
const tryGet = async (name, url, as, isSoft) => { try { return await get(url, as); } catch (e) { (isSoft ? soft : fail).push(name); console.error(name, e.message); return null; } };
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
fs.mkdirSync("data", { recursive: true });

// 1) 일별 자료
const usd = await tryGet("coingecko-usd", "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=90&interval=daily");
const krw = await tryGet("coingecko-krw", "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=krw&days=90&interval=daily");
const nowp = await tryGet("coingecko-now", "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,krw&include_24hr_change=true");
const start = day(now - 95 * 864e5);
const fx = await tryGet("frankfurter", `https://api.frankfurter.dev/v1/${start}..?base=USD&symbols=KRW,JPY`);
const fng = await tryGet("fear-greed", "https://api.alternative.me/fng/?limit=90");
if (usd && nowp) {
  const m = new Map(), put = (d, k, v) => { const r = m.get(d) || { date: d }; r[k] = v; m.set(d, r); };
  usd.prices.forEach(([t, v]) => put(day(t), "b_usd", Math.round(v)));
  (krw?.prices || []).forEach(([t, v]) => put(day(t), "b_krw", Math.round(v)));
  for (const [d, r] of Object.entries(fx?.rates || {})) { put(d, "usdkrw", r.KRW); put(d, "usdjpy", r.JPY); }
  (fng?.data || []).forEach((x) => put(day(+x.timestamp * 1000), "mood", +x.value));
  const rows = [...m.values()].filter((r) => r.b_usd != null).sort((a, b) => a.date.localeCompare(b.date));
  let lk = null, lj = null;
  for (const r of rows) { if (r.usdkrw != null) { lk = r.usdkrw; lj = r.usdjpy; } else { r.usdkrw = lk; r.usdjpy = lj; r.fx_filled = true; } for (const k of ["b_krw", "mood"]) if (r[k] === undefined) r[k] = null; }
  const last = rows[rows.length - 1], b = nowp.bitcoin;
  Object.assign(last, { b_usd_now: b.usd, b_krw_now: b.krw, chg24: Math.round(b.usd_24h_change * 100) / 100 });
  fs.writeFileSync("data/series.json", JSON.stringify({ at: now.toISOString(), rows }));
}

// 2) 반감기 사이클
const hist = await tryGet("blockchain", "https://api.blockchain.info/charts/market-price?timespan=all&format=json&sampled=false");
if (hist && nowp) {
  const v = hist.values.map((p) => ({ d: day(p.x * 1000), t: p.x * 1000, y: p.y })).filter((p) => p.y > 0);
  const H = [["2012", "2012-11-28"], ["2016", "2016-07-09"], ["2020", "2020-05-11"], ["2024", "2024-04-20"]];
  const rows = [];
  H.forEach(([name, hd], i) => {
    const t0 = Date.parse(hd + "T00:00:00Z"), t1 = i + 1 < H.length ? Date.parse(H[i + 1][1] + "T00:00:00Z") : Infinity;
    const seg = v.filter((p) => p.t >= t0 && p.t < t1); const base = seg[0].y, step = name === "2024" ? 2 : 7;
    seg.forEach((p, k) => { if (k % step === 0 || k === seg.length - 1) rows.push({ cycle: name, day: Math.round((p.t - t0) / 864e5), date: p.d, mult: Math.round(p.y / base * 1000) / 1000 }); });
    if (name === "2024") rows.push({ cycle: name, day: Math.round((now - t0) / 864e5), date: day(now), mult: Math.round(nowp.bitcoin.usd / base * 1000) / 1000, now: true });
  });
  fs.writeFileSync("data/cycles.json", JSON.stringify({ at: now.toISOString(), rows }));
}

// 3) 기사 제목(분위기·주제는 data/tone.json — Claude 예약 작업이 채움)
// 특수문자 코드 풀기(&amp;#8217; 처럼 두 번 감싼 것도 풀리게 &amp;를 먼저)
const NAMED = { quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", middot: "·" };
const ent = (s) => s.replace(/&amp;/g, "&")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, k) => NAMED[k.toLowerCase()] ?? m)
  .replace(/<[^>]+>/g, "").trim();
const items = [];
const rss = async (name, url, src, lang, n, isSoft) => {
  const x = await tryGet(name, url, "text", isSoft); if (!x) return;
  for (const it of x.split("<item>").slice(1, n + 1)) {
    const g = (t) => { const mm = it.match(new RegExp("<" + t + String.raw`[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?</` + t + ">")); return mm ? mm[1].trim() : ""; };
    let title = ent(g("title")), pub = src;
    if (name === "google-news") { const k = title.lastIndexOf(" - "); if (k > 0) { pub = title.slice(k + 3); title = title.slice(0, k); } } // 「제목 - 매체」 꼴은 구글 뉴스뿐
    const d = new Date(g("pubDate"));
    items.push({ time: isNaN(d) ? "" : d.toISOString(), source: pub, title, link: ent(g("link")), lang });
  }
};
await rss("google-news", "https://news.google.com/rss/search?q=%EB%B9%84%ED%8A%B8%EC%BD%94%EC%9D%B8&hl=ko&gl=KR&ceid=KR:ko", "Google 뉴스", "ko", 20);
// 구글 뉴스는 GitHub Actions에서 자주 막혀 국내 매체 RSS를 함께 받음
await rss("blockmedia", "https://www.blockmedia.co.kr/feed", "블록미디어", "ko", 10);
await rss("tokenpost", "https://www.tokenpost.kr/rss", "토큰포스트", "ko", 10, true); // Actions 주소에서는 403이 잦음
await rss("bloomingbit", "https://bloomingbit.io/rss.xml", "블루밍비트", "ko", 10, true);
await rss("coindesk", "https://www.coindesk.com/arc/outboundfeeds/rss/", "CoinDesk", "en", 10);
await rss("cointelegraph", "https://cointelegraph.com/rss", "Cointelegraph", "en", 10);
// 같은 기사가 여러 곳에서 오면 하나만
const seenT = new Set();
for (let i = items.length - 1; i >= 0; i--) { const k = items[i].title.replace(/\s+/g, ""); if (seenT.has(k)) items.splice(i, 1); else seenT.add(k); }

// 4) 해외 기사 제목 기계 번역(한 번 번역한 제목은 data/trans.json에 두고 다시 쓰지 않음)
const trans = read("data/trans.json", { map: {} }).map || {};
const gtx = async (q) => {
  const j = await get("https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ko&dt=t&q=" + encodeURIComponent(q));
  return (j?.[0] || []).map((x) => x[0]).join("").trim();
};
let trFail = 0;
for (const it of items) {
  if (it.lang !== "en") continue;
  if (!trans[it.title] && trFail < 3) {
    try { trans[it.title] = await gtx(it.title); }
    catch (e) { // 구글이 막으면(429) MyMemory로 한 번 더
      try { const j = await get("https://api.mymemory.translated.net/get?langpair=en|ko&q=" + encodeURIComponent(it.title)); const t = j?.responseData?.translatedText; if (j?.responseStatus == 200 && t && !/MYMEMORY WARNING/i.test(t)) trans[it.title] = t.trim(); else throw new Error("mymemory " + j?.responseStatus); }
      catch (e2) { trFail++; console.error("translate", e.message, "/", e2.message); }
    }
  }
  if (trans[it.title]) it.title_ko = trans[it.title];
}
if (trFail) soft.push("translate"); // 못 한 제목은 화면(브라우저)에서 대신 번역함

// 5) 낱말 규칙으로 먼저 분위기·주제를 매김(Claude 분류 data/tone.json이 있으면 화면에서 그쪽을 먼저 씀)
const POS = /상승|급등|급반등|반등|올랐|오른다|올라|증가|상향|매수|강세|순유입|돌파|사상\s*최고|최고치|회복|랠리|상회|추가\s*매입|매입|사들|승인|허용|호재|낙관|\b(rise|rises|rising|jump|jumps|surge|surges|rally|rallies|gain|gains|inflows?|record high|all-time high|approv\w*|adopt\w*|buys?|bought|bullish|rebound\w*|recover\w*|soar\w*|climb\w*)\b/i;
const NEG = /하락|급락|내렸|내린다|내려|떨어|감소|하향|투매|폭락|약세|매도|순유출|유출|해킹|탈취|사기|파산|청산|소송|제재|경고|우려|공포|손실|붕괴|밀려|무너|하회|비상|압수|기소|위기|\b(fall|falls|falling|drop|drops|plunge\w*|slump\w*|sell-?off|outflows?|hack\w*|exploit\w*|breach\w*|fraud|lawsuit|sues?|bans?|banned|crash\w*|liquidat\w*|warn\w*|fears?|loss(es)?|bearish|declin\w*|slid(e|es)?|tumbl\w*|sink\w*|lows?)\b/i;
const TOPIC = [
  ["보안·사고", /해킹|탈취|보안|사기|피싱|\b(hack\w*|exploit\w*|breach\w*|scam\w*|stolen|drain\w*|phishing)\b/i],
  ["규제·정책", /규제|법안|법률|금융위|금감원|공정위|심의|정부|정책|과세|세금|국회|법원|소송|SEC|CFTC|\b(regulat\w*|bill|law|senate|congress|tax\w*|court|lawsuit|policy|government)\b/i],
  ["기관·자금", /ETF|기관|상장사|트레저리|펀드|자금|매입|투자|유입|유출|\b(treasury|fund\w*|inflows?|outflows?|institution\w*|blackrock|strategy|buys?|bought)\b/i],
  ["시세·수급", /비트코인|BTC|이더리움|코인|토큰|알트|섹터|시황|김치\s*프리미엄|선물|\b(bitcoin|btc|ether\w*|crypto\w*|tokens?|altcoins?)\b/i],
  ["거시·주식", /연준|금리|물가|CPI|나스닥|증시|주식|주가|코스피|환율|유가|국채|관세|엔비디아|\b(fed|rates?|inflation|stocks?|equities|nasdaq|s&p|macro|tariffs?|oil|yields?|nvidia)\b/i],
];
for (const it of items) {
  const s = it.title + " " + (it.title_ko || "");
  const p = POS.test(s), n = NEG.test(s);
  it.rtone = p && !n ? "긍정" : n && !p ? "부정" : "중립";
  it.rtopic = (TOPIC.find(([, re]) => re.test(s)) || ["업계·기술"])[0];
}

if (items.length) {
  items.sort((a, b) => b.time.localeCompare(a.time));
  fs.writeFileSync("data/news.json", JSON.stringify({ at: now.toISOString(), rows: items }));
  // 번역 보관함은 최근 기사 것만 남김(커지지 않게)
  const keep = {}; for (const it of items) if (trans[it.title]) keep[it.title] = trans[it.title];
  fs.writeFileSync("data/trans.json", JSON.stringify({ at: now.toISOString(), by: "Google 번역·MyMemory(기계 번역)", map: keep }));
}

// 6) 분석용 자료 — data/daily.json은 날짜별로 계속 쌓음(지우지 않음), data/hist.json은 2013년부터의 긴 일별 값
//    깃허브 서버 주소가 막힐 수 있는 출처는 모두 soft(건너뜀)로 받고, 못 받으면 전에 쌓은 값을 그대로 둠
const D = read("data/daily.json", { rows: [], meta: { last: {} } });
D.meta = D.meta || { last: {} }; D.meta.last = D.meta.last || {};
const dm = new Map((D.rows || []).map((r) => [r.d, r]));
const putD = (d, k, v) => { if (v == null || !Number.isFinite(+v)) return; const r = dm.get(d) || { d }; r[k] = +v; dm.set(d, r); };
const have = (k) => { let n = 0; for (const r of dm.values()) if (r[k] != null) n++; return n; };
const due = (name, hours) => !!process.env.BACKFILL || !D.meta.last[name] || now - Date.parse(D.meta.last[name]) > hours * 36e5;
const done = (name) => { D.meta.last[name] = now.toISOString(); };
const rnd = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const today = day(now);

// 6-1) 환율(원/달러) — 프리미엄·상관 계산용. 처음 한 번은 400일치
for (const [d, r] of Object.entries(fx?.rates || {})) putD(d, "fx", r.KRW);
if (have("fx") < 250) { const j = await tryGet("frankfurter-long", `https://api.frankfurter.dev/v1/${day(now - 420 * 864e5)}..?base=USD&symbols=KRW`, "json", true); for (const [d, r] of Object.entries(j?.rates || {})) putD(d, "fx", r.KRW); }

// 6-2) 긴 일별 값과 MVRV(Coin Metrics 커뮤니티). 날짜 d의 값 = d일 마감 값. 하루 두 번만 받음
if (due("hist", 11) || !fs.existsSync("data/hist.json")) {
  const j = await tryGet("coinmetrics", "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc&metrics=CapMVRVCur,PriceUSD&frequency=1d&start_time=2013-01-01&page_size=10000", "json", true);
  const f = await tryGet("fear-greed-all", "https://api.alternative.me/fng/?limit=0", "json", true);
  const rows = (j?.data || []).filter((r) => r.PriceUSD != null);
  if (rows.length > 3000) {
    const start = rows[0].time.slice(0, 10), t0 = Date.parse(start + "T00:00:00Z"), n = Math.round((Date.parse(rows[rows.length - 1].time.slice(0, 10) + "T00:00:00Z") - t0) / 864e5) + 1;
    const usd = new Array(n).fill(null), mvrv = new Array(n).fill(null);
    for (const r of rows) { const i = Math.round((Date.parse(r.time.slice(0, 10) + "T00:00:00Z") - t0) / 864e5), p = +r.PriceUSD; usd[i] = p < 1000 ? rnd(p, 2) : Math.round(p); if (r.CapMVRVCur != null) mvrv[i] = rnd(+r.CapMVRVCur, 3); }
    for (let i = 1; i < n; i++) if (usd[i] == null) usd[i] = usd[i - 1]; // 빈 날은 앞 값
    const H = { at: now.toISOString(), by: "Coin Metrics Community(값·MVRV), alternative.me(심리)", start, usd, mvrv };
    const fd = (f?.data || []).map((x) => [+x.timestamp * 1000, +x.value]).filter((x) => Number.isFinite(x[1])).sort((a, b) => a[0] - b[0]);
    if (fd.length > 1000) { const m0 = day(fd[0][0]), mt = Date.parse(m0 + "T00:00:00Z"), mn = Math.round((fd[fd.length - 1][0] - mt) / 864e5) + 1, mood = new Array(mn).fill(null); for (const [t, v] of fd) mood[Math.round((t - mt) / 864e5)] = v; H.mood0 = m0; H.mood = mood; }
    else { const old = read("data/hist.json", null); if (old?.mood) { H.mood0 = old.mood0; H.mood = old.mood; } }
    fs.writeFileSync("data/hist.json", JSON.stringify(H)); done("hist");
  }
}

// 6-3) 파생(OKX 무기한 펀딩비·전체 미결제약정, Deribit 만기별 선물) — 바이낸스 선물은 깃허브 서버(미국)에서 막혀 화면에서 직접 받음
if (due("okx", 2)) {
  const frs = []; let after = "";
  for (let p = 0; p < (have("fr") < 60 ? 8 : 1); p++) {
    const j = await tryGet("okx-funding", "https://www.okx.com/api/v5/public/funding-rate-history?instId=BTC-USDT-SWAP&limit=100" + (after ? "&after=" + after : ""), "json", true);
    const a = j?.data || []; if (!a.length) break; frs.push(...a); after = a[a.length - 1].fundingTime;
  }
  const by = new Map(); for (const x of frs) { const d = day(+x.fundingTime), v = +(x.realizedRate || x.fundingRate); if (!Number.isFinite(v)) continue; (by.get(d) || by.set(d, []).get(d)).push(v); }
  for (const [d, a] of by) if (d !== today || a.length >= 3) putD(d, "fr", rnd(a.reduce((s, v) => s + v, 0) / a.length * 100, 5)); // 8시간 펀딩비의 하루 평균(%)
  const oi = await tryGet("okx-oi", "https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=1D", "json", true);
  for (const x of oi?.data || []) putD(day(+x[0]), "oi", rnd(+x[1] / 1e9, 3)); // 십억 달러
  if (frs.length || oi) done("okx");
}
if (due("deribit", 2)) {
  const dv = await tryGet("deribit-dvol", `https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&start_timestamp=${now - (have("dv") < 60 ? 400 : 12) * 864e5}&end_timestamp=${+now}&resolution=1D`, "json", true);
  for (const x of dv?.result?.data || []) putD(day(x[0]), "dv", rnd(x[4], 2));
  const fut = await tryGet("deribit-futures", "https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=future", "json", true);
  const MON = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
  const term = [];
  for (const x of fut?.result || []) {
    const m = /^BTC-(\d{1,2})([A-Z]{3})(\d{2})$/.exec(x.instrument_name || ""); if (!m || !(x.mark_price > 0) || !(x.estimated_delivery_price > 0)) continue;
    const exp = Date.UTC(2000 + +m[3], MON[m[2]], +m[1], 8), days = (exp - now) / 864e5; if (days < 0.5) continue;
    const prem = (x.mark_price / x.estimated_delivery_price - 1) * 100;
    term.push({ name: x.instrument_name, exp: day(exp), days: rnd(days, 1), mark: Math.round(x.mark_price), index: Math.round(x.estimated_delivery_price), prem: rnd(prem, 3), ann: rnd(prem * 365 / days, 2), oi: Math.round(x.open_interest || 0) });
  }
  term.sort((a, b) => a.days - b.days);
  if (term.length) {
    fs.writeFileSync("data/deriv.json", JSON.stringify({ at: now.toISOString(), by: "Deribit 공개 시세", term }));
    const q = term.filter((t) => t.days >= 30).sort((a, b) => Math.abs(a.days - 90) - Math.abs(b.days - 90))[0]; if (q) putD(today, "bs", q.ann); // 석 달쯤 남은 만기의 연율 베이시스(%)
  }
  if (dv || fut) done("deribit");
}

// 6-4) 거시(야후 파이낸스 일별 종가, 안 되면 FRED) — 달러지수·나스닥·금·미 10년물
if (due("macro", 2)) {
  const yh = async (key, sym, name) => {
    const j = await tryGet(name, `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${have(key) < 150 ? "2y" : "1mo"}&interval=1d`, "json", true);
    const r = j?.chart?.result?.[0], ts = r?.timestamp || [], cl = r?.indicators?.quote?.[0]?.close || []; let n = 0;
    ts.forEach((t, i) => { if (cl[i] != null) { putD(day(t * 1000), key, rnd(cl[i], key === "y10" ? 3 : 2)); n++; } });
    return n;
  };
  const fred = async (key, id, name) => {
    const tx = await tryGet(name, `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${day(now - (have(key) < 150 ? 730 : 30) * 864e5)}`, "text", true); let n = 0;
    for (const ln of (tx || "").split(/\r?\n/).slice(1)) { const [d, v] = ln.split(","); if (/^\d{4}-\d\d-\d\d$/.test(d) && v && Number.isFinite(+v)) { putD(d, key, rnd(+v, key === "y10" ? 3 : 2)); n++; } }
    return n;
  };
  let ok = 0;
  ok += await yh("dxy", "DX-Y.NYB", "yahoo-dxy");
  ok += await yh("gold", "GC=F", "yahoo-gold");
  ok += (await yh("ndq", "^IXIC", "yahoo-nasdaq")) || (await fred("ndq", "NASDAQCOM", "fred-nasdaq"));
  ok += (await yh("y10", "^TNX", "yahoo-us10y")) || (await fred("y10", "DGS10", "fred-us10y"));
  if (ok) done("macro");
}

// 6-5) 현물 ETF 하루 순유입(Bitbo 공개 표, 백만 달러) — 표에 보이는 최근 며칠만 오므로 날마다 쌓음
if (due("etf", 5)) {
  const tx = await tryGet("bitbo-etf", "https://bitbo.io/treasuries/etf-flows/", "text", true);
  const MN = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 }; let n = 0;
  for (const tr of (tx || "").split(/<tr[\s>]/).slice(1)) {
    const sp = [...tr.matchAll(/<span>([^<]*)<\/span>/g)].map((m) => m[1].trim());
    const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(sp[0] || ""); if (!m || !MN[m[1]] || sp.length < 3) continue;
    const num = (s) => { const neg = /^\(.*\)$/.test(s) || /^-/.test(s); const v = parseFloat(s.replace(/[(),\s-]/g, "")); return Number.isFinite(v) ? (neg ? -v : v) : null; };
    const tot = num(sp[sp.length - 1]); if (tot == null) continue;
    putD(`${m[3]}-${String(MN[m[1]]).padStart(2, "0")}-${m[2].padStart(2, "0")}`, "etf", rnd(tot, 1)); n++;
  }
  if (tx && !n) soft.push("bitbo-etf-parse");
  if (n) done("etf");
}

// 6-6) 스테이블코인 공급(DefiLlama, 십억 달러) — 응답이 커서 하루 한 번
if (due("stable", 20)) {
  const s = await tryGet("llama-stable", "https://stablecoins.llama.fi/stablecoincharts/all", "json", true);
  if (Array.isArray(s) && s.length) { for (const x of s.slice(have("st") < 300 ? -760 : -8)) putD(day(+x.date * 1000), "st", rnd((x.totalCirculatingUSD?.peggedUSD || 0) / 1e9, 2)); done("stable"); }
}

// 6-7) 도미넌스(CoinGecko, %) — 과거 값은 무료로 안 주므로 오늘 값을 날마다 쌓음
{ const g = await tryGet("coingecko-global", "https://api.coingecko.com/api/v3/global", "json", true); const v = g?.data?.market_cap_percentage?.btc; if (v) putD(today, "dom", rnd(v, 2)); }

// 6-8) 국내 프리미엄(업비트 원화 일봉 ÷ (바이낸스 USDT 일봉 × 원/달러) − 1, %) — 업비트는 브라우저 요청을 10초에 1번으로 묶으므로 화면에서 받지 않고 여기서 쌓음
if (due("prem", 3)) {
  const up = await tryGet("upbit-days", "https://api.upbit.com/v1/candles/days?market=KRW-BTC&count=200", "json", true);
  const bn = await tryGet("binance-days", "https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=220", "json", true);
  if (Array.isArray(up) && Array.isArray(bn)) {
    const u = new Map(bn.map((r) => [day(r[0]), +r[4]])), fxs = [...dm.values()].filter((r) => r.fx != null).sort((a, b) => a.d.localeCompare(b.d));
    const fxOn = (d) => { let v = null; for (const r of fxs) { if (r.d > d) break; v = r.fx; } return v; };
    for (const c of up) { const d = (c.candle_date_time_utc || "").slice(0, 10); if (!d || d === today) continue; const us = u.get(d), f = fxOn(d); if (us && f) putD(d, "kp", rnd((c.trade_price / (us * f) - 1) * 100, 2)); }
    done("prem");
  }
}

// 6-9) 기사 분위기 기록 — 기사마다 한 번만 세고(한국 날짜 기준), 나중에 Claude 분류로 바뀌면 고쳐 셈
{
  const TL = read("data/tonelog.json", { seen: {} }), seen = TL.seen || {}, toneMap = read("data/tone.json", { map: {} }).map || {};
  const kday = (iso) => new Date(Date.parse(iso) + 9 * 36e5).toISOString().slice(0, 10);
  const h32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const TK = { 긍정: "tp", 중립: "tu", 부정: "tn" }, liveIds = new Set();
  for (const it of items) {
    if (!it.time) continue; const id = h32(it.title.replace(/\s+/g, "")); liveIds.add(id);
    const k = TK[(toneMap[it.title] || {}).tone || it.rtone]; if (!k) continue;
    const d = kday(it.time), prev = seen[id]; if (prev && prev[1] === k) continue;
    if (prev) { const r0 = dm.get(prev[0]); if (r0 && r0[prev[1]] > 0) r0[prev[1]]--; }
    const r = dm.get(prev ? prev[0] : d) || { d: prev ? prev[0] : d }; r[k] = (r[k] || 0) + 1; dm.set(r.d, r); seen[id] = [r.d, k];
  }
  const cut = day(now - 4 * 864e5); for (const [id, v] of Object.entries(seen)) if (v[0] < cut && !liveIds.has(id)) delete seen[id]; // 목록에 아직 있는 기사는 남겨 두 번 세지 않게
  if (items.length) fs.writeFileSync("data/tonelog.json", JSON.stringify({ at: now.toISOString(), seen }));
}

D.rows = [...dm.values()].sort((a, b) => a.d.localeCompare(b.d));
fs.writeFileSync("data/daily.json", JSON.stringify({ at: now.toISOString(), meta: D.meta, rows: D.rows }));

fs.writeFileSync("data/status.json", JSON.stringify({ at: now.toISOString(), failed: fail, soft }));
console.log("done", now.toISOString(), "failed:", fail.join(",") || "none", "skipped:", soft.join(",") || "none");
