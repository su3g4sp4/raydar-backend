// ══════════════════════════════════════════════════════
// 淘寶 / 1688 商品抓取伺服器
// POST /scrape  { url: "https://item.taobao.com/..." }
// 回傳 { title, desc, image_url, price, shop_name }
// ══════════════════════════════════════════════════════
const http      = require('http');
const puppeteer = require('puppeteer');
const fs        = require('fs');
const sharp     = require('sharp');

// COOKIES_FILE → fall back to TAOBAO_COOKIES_JSON env var (cookies as raw JSON string)
const COOKIES_FILE = process.env.COOKIES_FILE || 'C:/Users/omen/Desktop/電商/taobao_cookies.json';
const PORT = process.env.PORT || 3002;

function _puppeteerLaunchOpts(extraArgs = []) {
  const opts = {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled',
      '--disable-dev-shm-usage',
      ...extraArgs,
    ],
  };
  // Cloud (Linux) uses bundled chromium via env; local Windows falls back to system Chrome.
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    opts.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  } else if (process.platform === 'win32' && fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')) {
    opts.executablePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  }
  return opts;
}

// 長駐的 browser instance（共用，避免每次請求都啟動）
let _browser = null;
async function getBrowser() {
  if (_browser && _browser.isConnected()) return _browser;
  _browser = await puppeteer.launch(_puppeteerLaunchOpts());
  console.log('🌐 Puppeteer browser 啟動');
  return _browser;
}

// 透過 Puppeteer 下載圖片（帶 Taobao cookies，繞過 CDN 防盜鏈/地區封鎖）
// 用 page.goto(imageUrl) 直接導航到圖片，避開 page.evaluate(fetch) 的 CORS 問題
async function fetchImageViaBrowser(imageUrl) {
  const cookies = loadCookies();
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setExtraHTTPHeaders({
      'Referer':         'https://world.taobao.com/',
      'Accept':          'image/webp,image/apng,image/*,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    });
    await page.setCookie(...cookies);

    // 直接導航到圖片 URL（非 fetch，不受 CORS 限制）
    let response;
    try {
      response = await page.goto(imageUrl, { waitUntil: 'load', timeout: 30000 });
    } catch(e) {
      return { error: 'navigate failed: ' + e.message };
    }
    if (!response) return { error: 'no response from page.goto' };

    const status      = response.status();
    let   contentType = response.headers()['content-type'] || 'image/jpeg';
    let   buf         = await response.buffer();

    if (status >= 400) {
      return { error: 'HTTP ' + status, contentType, size: buf.length };
    }
    // 偵測 Alibaba CDN 的 1x1 placeholder GIF（這種情況代表圖片被擋）
    if (buf.length < 200 && contentType.includes('gif')) {
      return { error: 'placeholder GIF (' + buf.length + ' bytes), image blocked', contentType, size: buf.length };
    }

    // remove.bg / PhotoRoom 只吃 jpg/png/webp；avif/heic 等新格式需轉 JPG
    const okFormats = /image\/(jpeg|jpg|png|webp)/i;
    if (!okFormats.test(contentType)) {
      try {
        const originalType = contentType;
        const originalSize = buf.length;
        buf = await sharp(buf).jpeg({ quality: 90 }).toBuffer();
        contentType = 'image/jpeg';
        console.log(`🔁 格式轉換：${originalType} (${originalSize}B) → image/jpeg (${buf.length}B)`);
      } catch(e) {
        return { error: 'format convert failed: ' + e.message, contentType, size: buf.length };
      }
    }

    return { buffer: buf, contentType, size: buf.length, status };
  } finally {
    await page.close().catch(() => {});
  }
}

function loadCookies() {
  try {
    let raw;
    if (process.env.TAOBAO_COOKIES_JSON) {
      // Cloud: cookies provided as env var (raw JSON string)
      raw = JSON.parse(process.env.TAOBAO_COOKIES_JSON);
    } else {
      raw = JSON.parse(fs.readFileSync(COOKIES_FILE, 'utf8'));
    }
    return raw.map(c => ({
      name:     c.name,
      value:    c.value,
      domain:   c.domain  || '.taobao.com',
      path:     c.path    || '/',
      httpOnly: c.httpOnly || false,
      secure:   c.secure   || false,
    }));
  } catch(e) {
    console.error('❌ 讀取 cookies 失敗:', e.message);
    return [];
  }
}

// 啟動時檢查 cookies 新鮮度 — 淘寶 session cookies 通常 7-14 天過期
function checkCookiesFreshness() {
  try {
    const stat = fs.statSync(COOKIES_FILE);
    const ageDays = (Date.now() - stat.mtimeMs) / (1000 * 60 * 60 * 24);
    if (ageDays > 14) {
      console.warn(`⚠️  cookies 已 ${ageDays.toFixed(1)} 天沒更新，很可能過期 — 建議重新匯出 taobao_cookies.json`);
    } else if (ageDays > 7) {
      console.warn(`⚠️  cookies 已 ${ageDays.toFixed(1)} 天，接近過期`);
    } else {
      console.log(`✅ cookies 新鮮（${ageDays.toFixed(1)} 天前更新）`);
    }
  } catch(e) {
    console.warn('⚠️  無法檢查 cookies 檔案:', e.message);
  }
}

async function scrapeTaobao(url) {
  const cookies = loadCookies();
  const browser = await puppeteer.launch(_puppeteerLaunchOpts());

  const page = await browser.newPage();
  try {
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setCookie(...cookies);
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'zh-TW,zh;q=0.9' });

    // 只取 item id，避免追蹤參數造成問題；保留原 host（tmall / taobao 不同平台）
    const origUrl = new URL(url);
    const itemId = origUrl.searchParams.get('id');
    const isTmall = /tmall\./i.test(origUrl.hostname);
    const cleanUrl = isTmall
      ? `https://detail.tmall.com/item.htm?id=${itemId}`
      : `https://item.taobao.com/item.htm?id=${itemId}`;

    await page.goto(cleanUrl, { waitUntil: 'networkidle2', timeout: 35000 });

    // 確認有沒有跳到登入頁
    if (page.url().includes('login')) {
      throw new Error('NEED_LOGIN: cookies 已過期，請重新匯出');
    }

    // 等主內容載入
    await page.waitForSelector('h1, .mainTitle, [class*="title"]', { timeout: 10000 }).catch(() => {});

    const data = await page.evaluate(() => {
      // ── 標題 ─────────────────────────────────────────
      function getTitle() {
        const selectors = [
          'h1',
          '.mainTitle',
          '[data-spm="title"]',
          '[class*="ItemHeader"] h1',
          '[class*="mainTitle"]',
          '[class*="title--"]',
          '.tb-detail-hd h1',
        ];
        for (const s of selectors) {
          const el = document.querySelector(s);
          if (el) {
            const t = (el.innerText || '').trim();
            if (t.length > 5 && t.length < 200) return t;
          }
        }
        // fallback: page title 去掉 "-淘寶網" / "-淘宝网" / "- 天猫" 等後綴
        return document.title
          .replace(/\s*[-–—]\s*(淘寶網|淘宝网|天猫|天貓|Taobao).*$/i, '')
          .trim();
      }

      // ── 主圖 ──────────────────────────────────────────
      function getMainImage() {
        // 優先找大圖
        const selectors = [
          '.tb-main-pic img',
          '.J_ImgBooth',
          '[data-spm="image"] img',
          '[class*="MainPic"] img',
          '[class*="mainPic"] img',
          '[class*="gallery"] img',
          '.main-img img',
        ];
        for (const s of selectors) {
          const el = document.querySelector(s);
          if (el) {
            const src = el.src || el.getAttribute('data-src') || el.getAttribute('data-lazy-src');
            if (src && src.includes('alicdn') && !src.includes('132-24')) return src;
          }
        }
        // 抓最大的 alicdn 圖
        const imgs = Array.from(document.querySelectorAll('img'));
        const candidates = imgs
          .map(i => ({
            src: i.src || i.getAttribute('data-src') || '',
            w: i.naturalWidth || parseInt(i.getAttribute('width')) || 0,
          }))
          .filter(i => i.src && i.src.includes('alicdn') && !i.src.includes('132-24') && !i.src.includes('logo'))
          .sort((a, b) => b.w - a.w);
        return candidates[0]?.src || null;
      }

      // ── 價格 ──────────────────────────────────────────
      function getPrice() {
        // 優先：已知的舊 selectors
        const fastSelectors = [
          '.tb-rmb-num',
          '[class*="price"] em',
          '[class*="Price"] em',
          '.ItemHeader--price',
          '[class*="OriPrice"]',
        ];
        for (const s of fastSelectors) {
          const el = document.querySelector(s);
          const t = el && el.innerText.trim();
          if (t && /\d/.test(t)) return t;
        }
        // 新版淘寶：價格常在 [class*="priceWrap"]/[class*="priceCon"]/[class*="price--"] 容器內的 span
        const containers = document.querySelectorAll(
          '[class*="priceWrap"],[class*="priceCon"],[class*="price--"],[class*="priceText"],[class*="priceInt"]'
        );
        const candidates = [];
        containers.forEach(c => {
          // 掃容器下的所有文字節點
          c.querySelectorAll('span, em, strong, b, i').forEach(el => {
            if (el.children.length > 0) return;
            const t = (el.innerText || '').trim();
            const m = t.match(/^[¥￥$]?\s*(\d+(?:\.\d{1,2})?)$/);
            if (m) {
              const v = parseFloat(m[1]);
              if (v > 0 && v < 99999) candidates.push(v);
            }
          });
          // 容器本身的文字（如 "¥ 13.23"）
          const ct = (c.innerText || '').trim();
          const m2 = ct.match(/[¥￥$]\s*(\d+(?:\.\d{1,2})?)/);
          if (m2) {
            const v = parseFloat(m2[1]);
            if (v > 0 && v < 99999) candidates.push(v);
          }
        });
        if (candidates.length > 0) {
          // 取最小有效價格（通常是促銷價，排除 0.00）
          const valid = candidates.filter(v => v >= 0.5).sort((a, b) => a - b);
          if (valid.length > 0) return '¥' + valid[0].toFixed(2).replace(/\.?0+$/, '');
        }
        return '';
      }

      // ── 描述（規格屬性）──────────────────────────────
      function getDesc() {
        const selectors = [
          '.attributes-list li',
          '.prop-item',
          '[class*="attributes"] li',
          '[class*="Attribute"] li',
          '.tb-detail-list li',
        ];
        const items = [];
        for (const s of selectors) {
          document.querySelectorAll(s).forEach(el => {
            const t = el.innerText.trim();
            if (t && t.length > 2) items.push(t);
          });
          if (items.length >= 3) break;
        }
        // 如果沒有屬性，用 meta description
        if (items.length === 0) {
          const meta = document.querySelector('meta[name="description"]');
          if (meta) return meta.content.substring(0, 200);
        }
        return items.slice(0, 8).join('；');
      }

      // ── 店鋪名 ────────────────────────────────────────
      function getShopName() {
        const selectors = [
          '.siteShop strong',
          '[class*="shopName--"]',   // 新版淘寶：shopName--cSjM9uKk
          '[class*="ShopName"]',
          '[class*="shopNameWrap"]',
          '.tb-shop-name a',
          '[data-spm="shopinfo"] a',
        ];
        for (const s of selectors) {
          const el = document.querySelector(s);
          if (!el) continue;
          const t = (el.innerText || '').trim().split('\n')[0].trim();
          if (t && t.length > 1 && t.length < 30) return t;
        }
        return '';
      }

      // ── 所有商品圖（可選） ────────────────────────────
      function getGalleryImages() {
        const imgs = Array.from(document.querySelectorAll(
          '.tb-thumb img, [class*="thumb"] img, [class*="Thumb"] img, .J_Subnail img'
        ));
        return imgs
          .map(i => i.src || i.getAttribute('data-src') || '')
          .filter(s => s && s.includes('alicdn') && !s.includes('132-24'))
          .slice(0, 6);
      }

      return {
        title:      getTitle(),
        desc:       getDesc(),
        image_url:  getMainImage(),
        price:      getPrice(),
        shop_name:  getShopName(),
        gallery:    getGalleryImages(),
      };
    });

    data.source = 'taobao';
    data.item_id = itemId;

    // ── 白底偵測：分析候選圖 4 角落亮度，挑最乾淨的（非情境照）──────
    const candidates = [data.image_url, ...(data.gallery || [])]
      .filter(Boolean)
      .filter((v, i, a) => a.indexOf(v) === i)  // dedupe
      .slice(0, 6);
    if (candidates.length > 1) {
      try {
        const scored = await page.evaluate(async (urls) => {
          const analyze = (url) => new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            const done = (result) => resolve({ url, ...result });
            img.onload = () => {
              try {
                const W = 100;
                const c = document.createElement('canvas');
                c.width = W; c.height = W;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0, W, W);
                // 1) 四角亮度
                const sample = (x, y) => {
                  const d = ctx.getImageData(x, y, 15, 15).data;
                  let s = 0, n = 0;
                  for (let i = 0; i < d.length; i += 4) {
                    s += (d[i] + d[i+1] + d[i+2]) / 3;
                    n++;
                  }
                  return s / n;
                };
                const corners = [sample(0,0), sample(W-15,0), sample(0,W-15), sample(W-15,W-15)];
                const cornerMin = Math.min(...corners);
                // 2) 中心 70x70 區邊緣密度（文字=高邊緣）
                const region = ctx.getImageData(15, 15, 70, 70).data;
                const RW = 70;
                let edges = 0, darkPx = 0, total = 0;
                for (let y = 0; y < RW; y++) {
                  for (let x = 0; x < RW; x++) {
                    const i = (y * RW + x) * 4;
                    const b = (region[i] + region[i+1] + region[i+2]) / 3;
                    if (b < 60) darkPx++;
                    total++;
                    if (x < RW - 1) {
                      const j = (y * RW + (x+1)) * 4;
                      const bj = (region[j] + region[j+1] + region[j+2]) / 3;
                      if (Math.abs(b - bj) > 50) edges++;
                    }
                  }
                }
                const edgeDensity = edges / (RW * (RW - 1));
                const darkRatio = darkPx / total;
                done({ min: cornerMin, avg: corners.reduce((a,b)=>a+b,0)/4, edgeDensity, darkRatio });
              } catch (e) {
                done({ min: -1, edgeDensity: 1, darkRatio: 1, err: 'tainted or read err' });
              }
            };
            img.onerror = () => done({ min: -1, edgeDensity: 1, darkRatio: 1, err: 'load fail' });
            setTimeout(() => done({ min: -1, edgeDensity: 1, darkRatio: 1, err: 'timeout' }), 8000);
            img.src = url;
          });
          return Promise.all(urls.map(analyze));
        }, candidates);

        // 過濾：4 角必須白 (min>220) AND 中心邊緣密度低 (edgeDensity<0.15) AND 中心暗像素少 (darkRatio<0.10)
        // 以上三項同時通過視為「乾淨純產品圖（無文字覆蓋）」
        // 排序：先按 edgeDensity 升序（越少文字/邊越好），同分再按 cornerMin 降序
        const clean = scored
          .filter(s => s.min > 220 && s.edgeDensity < 0.15 && s.darkRatio < 0.10)
          .sort((a, b) => a.edgeDensity - b.edgeDensity || b.min - a.min);
        if (clean.length > 0 && clean[0].url !== data.image_url) {
          console.log(`🔄 換乾淨圖: ${data.image_url.slice(-30)} → ${clean[0].url.slice(-30)} (min=${clean[0].min.toFixed(0)}, edge=${(clean[0].edgeDensity*100).toFixed(1)}%)`);
          data.image_url_original = data.image_url;
          data.image_url = clean[0].url;
        }
        data.cleanness_scores = scored.map(s => ({
          url: s.url.slice(-40),
          min: s.min?.toFixed?.(0) ?? s.min,
          edge: s.edgeDensity != null ? (s.edgeDensity*100).toFixed(1) + '%' : null,
          darkRatio: s.darkRatio != null ? (s.darkRatio*100).toFixed(1) + '%' : null,
          err: s.err,
        }));
        data.cleanness_ok = clean.length;
      } catch (e) {
        console.warn('⚠️  白底偵測失敗:', e.message);
        data.cleanness_error = e.message;
      }
    } else {
      data.cleanness_skipped = 'only ' + candidates.length + ' candidate';
    }

    // 清理選定圖片 URL（移除尺寸後綴，取得原始大圖）
    if (data.image_url) {
      data.image_url = data.image_url
        .replace(/_\d+x\d+\.jpg.*$/, '.jpg')
        .replace(/_\d+x\d+q\d+\.jpg.*$/, '.jpg')
        .replace(/\?.*/,'')
        .split('.jpg')[0] + '.jpg';
    }

    // 偵測 cookies 失效：淘寶對未登入 scraper 回傳空殼頁（title = "商品详情"/"商品詳情"）
    const FALLBACK_TITLES = ['商品详情', '商品詳情', '淘寶網', '淘宝网'];
    if (FALLBACK_TITLES.some(f => data.title === f)) {
      console.warn('⚠️  抓到 fallback title「' + data.title + '」— cookies 可能已失效，建議重新匯出 taobao_cookies.json');
      data.cookies_warning = 'cookies may be expired';
    }

    console.log(`✅ 抓取完成: ${data.title?.substring(0,40)} | 價:${data.price||'—'} | 店:${data.shop_name||'—'}`);
    return data;

  } finally {
    await browser.close();
  }
}

// ── HTTP 伺服器 ────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'GET' && (req.url === '/ping' || req.url === '/' || req.url === '/health')) {
    res.writeHead(200); res.end(JSON.stringify({ status: 'ok' })); return;
  }

  // 圖片下載 endpoint — 用 Puppeteer browser 帶 cookies 下載，繞過 CDN 擋
  // POST /fetch_image  { url: "https://img.alicdn.com/..." }
  // 回傳：直接二進位圖片資料（Content-Type: image/jpeg 等），n8n HTTP Request 可直接當 File 接收
  if (req.method === 'POST' && req.url === '/fetch_image') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      try {
        const { url } = JSON.parse(body);
        if (!url) { res.writeHead(400); res.end(JSON.stringify({ error: 'url required' })); return; }
        console.log('🖼️  下載圖片:', url.substring(0, 100));

        // localhost / 127.0.0.1 短路：直接 standard HTTP fetch（puppeteer 對 localhost 會被 ERR_BLOCKED_BY_CLIENT）
        const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url);
        let result;
        if (isLocal) {
          try {
            const u = new URL(url);
            const lib = u.protocol === 'https:' ? require('https') : require('http');
            result = await new Promise((resolve, reject) => {
              lib.get(url, (r) => {
                if (r.statusCode < 200 || r.statusCode >= 300) {
                  return resolve({ error: 'HTTP ' + r.statusCode, contentType: r.headers['content-type'] || '', size: 0 });
                }
                const chunks = [];
                r.on('data', (c) => chunks.push(c));
                r.on('end', () => resolve({
                  buffer: Buffer.concat(chunks),
                  contentType: r.headers['content-type'] || 'image/jpeg',
                  size: chunks.reduce((a, c) => a + c.length, 0),
                  status: r.statusCode,
                }));
                r.on('error', reject);
              }).on('error', reject);
            });
          } catch (e) {
            result = { error: 'localhost fetch failed: ' + e.message };
          }
        } else {
          result = await fetchImageViaBrowser(url);
        }
        if (result.error) {
          console.error('❌ 下載失敗:', result.error, '| ct:', result.contentType, '| size:', result.size);
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: result.error, contentType: result.contentType, size: result.size }));
          return;
        }

        console.log('✅ 下載成功:', result.contentType, result.size, 'bytes (HTTP', result.status + ')');
        res.writeHead(200, {
          'Content-Type':   result.contentType,
          'Content-Length': result.buffer.length,
          'Access-Control-Allow-Origin': '*',
        });
        res.end(result.buffer);
      } catch(e) {
        console.error('❌ fetch_image 錯誤:', e.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/scrape') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      try {
        const { url } = JSON.parse(body);
        if (!url) { res.writeHead(400); res.end(JSON.stringify({ error: 'url required' })); return; }

        console.log('🔍 抓取:', url.substring(0, 80));
        const data = await scrapeTaobao(url);
        res.writeHead(200); res.end(JSON.stringify(data));
      } catch(e) {
        console.error('❌', e.message);
        res.writeHead(500); res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  res.writeHead(404); res.end();
});

server.listen(PORT, () => {
  console.log(`🛒 淘寶抓取伺服器啟動：http://localhost:${PORT}`);
  console.log('   POST /scrape        { "url": "https://item.taobao.com/..." }');
  console.log('   POST /fetch_image   { "url": "https://img.alicdn.com/..." }');
  console.log('   GET  /ping');
  checkCookiesFreshness();
});
