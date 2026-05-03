'use strict';

const http = require('http');
const puppeteer = require('puppeteer');

// ─── Font registry ───────────────────────────────────────────────────────────
// 字型 fallback chain：中國 ZCOOL/Ma Shan 系列通常只涵蓋簡體字，
// 遇到繁體獨有字（如 涼、臺、亮、鑽）會倒退到瀏覽器預設。
// 補 Noto Sans TC / JhengHei / PingFang 等繁中字型確保完整涵蓋。
const TC_FALLBACK = `'Noto Sans TC','Microsoft JhengHei UI','PingFang TC',sans-serif`;
const FONTS = {
  'Noto Sans TC':           { load: 'Noto+Sans+TC:wght@300;400;500;700;900',  css: `'Noto Sans TC','Microsoft JhengHei UI','PingFang TC',sans-serif` },
  'Noto Serif TC':          { load: 'Noto+Serif+TC:wght@300;400;700;900',     css: `'Noto Serif TC','DFKai-SB','PingFang TC',serif` },
  'ZCOOL QingKe HuangYou':  { load: 'ZCOOL+QingKe+HuangYou',                 css: `'ZCOOL QingKe HuangYou',${TC_FALLBACK}` },
  'Ma Shan Zheng':           { load: 'Ma+Shan+Zheng',                         css: `'Ma Shan Zheng',${TC_FALLBACK}` },
  'Liu Jian Mao Cao':        { load: 'Liu+Jian+Mao+Cao',                      css: `'Liu Jian Mao Cao',${TC_FALLBACK}` },
  'Long Cang':               { load: 'Long+Cang',                             css: `'Long Cang',${TC_FALLBACK}` },
  'ZCOOL XiaoWei':           { load: 'ZCOOL+XiaoWei',                         css: `'ZCOOL XiaoWei',${TC_FALLBACK}` },
  'Zhi Mang Xing':           { load: 'Zhi+Mang+Xing',                         css: `'Zhi Mang Xing',${TC_FALLBACK}` },
};

// ─── Build Google Fonts URL (all 8 fonts in one link) ────────────────────────
function buildFontsUrl() {
  const families = Object.values(FONTS).map(f => f.load).join('&family=');
  return `https://fonts.googleapis.com/css2?family=${families}&display=swap`;
}

// ─── Lucide icon library (統一線條風格 icon — 取代 emoji) ─────────────────────
// Source: lucide.dev (MIT license). ViewBox 固定 24x24。
// 這些 path 設計為 stroke mode，色由 caller 指定（stroke="..."）。
const LUCIDE_ICONS = {
  // 品質/保證
  'shield-check':  '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  'check-circle':  '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  'badge-check':   '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
  'award':         '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>',
  // 速度/時效/物流
  'zap':           '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  'clock':         '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  'truck':         '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  // 情感/可愛
  'heart':         '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.29 1.51 4.04 3 5.5l7 7Z"/>',
  'sparkles':      '<path d="M9.9 15.5A2 2 0 0 0 8.5 14.1l-6.1-1.6a.5.5 0 0 1 0-.9L8.5 9.9A2 2 0 0 0 9.9 8.5l1.6-6.1a.5.5 0 0 1 .9 0L14 8.5a2 2 0 0 0 1.4 1.4l6.1 1.6a.5.5 0 0 1 0 .9l-6.1 1.6a2 2 0 0 0-1.4 1.4l-1.6 6.1a.5.5 0 0 1-.9 0z"/>',
  'gift':          '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
  'star':          '<polygon points="12 2 15 9 22 10 17 15 18 22 12 19 6 22 7 15 2 10 9 9"/>',
  'smile':         '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>',
  // 功能/特性
  'flame':         '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  'droplet':       '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
  'sun':           '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  'moon':          '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  'leaf':          '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19.2 2.3c1.7 3.2 1.8 8 .2 12-1.2 3-3.6 5.3-6.3 6.4-2.2.9-4.1 1-5.4 1Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6"/>',
  'recycle':       '<path d="M7 19H4.8a1.8 1.8 0 0 1-1.6-2.7L7.2 9.5"/><path d="M11 19h8.2a1.8 1.8 0 0 0 1.55-2.7L19.5 14.1"/><path d="m14 16-3 3 3 3"/><path d="M8.3 13.6 7.2 9.5 3.1 10.6"/>',
  'package':       '<path d="M11 21.7a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7z"/><path d="M12 22V12"/><path d="m3.3 7 7.7 4.7a2 2 0 0 0 2 0L20.7 7"/>',
  'tag':           '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1"/>',
  'percent':       '<line x1="19" x2="5" y1="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  // 電子/3C
  'music':         '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  'lightbulb':     '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  'wifi':          '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.86a10 10 0 0 1 14 0"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/>',
  'battery-charging': '<path d="M15 7h1a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2"/><path d="M6 7H3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h3"/><path d="m11 7-3 5h4l-3 5"/><line x1="22" x2="22" y1="11" y2="13"/>',
  'snowflake':     '<path d="M2 12h20"/><path d="M12 2v20"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/>',
  'thermometer':   '<path d="M14 4v10.5a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  'volume-2':      '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>',
  // 食品/生活
  'utensils':      '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  'coffee':        '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z"/><path d="M6 2v2"/><path d="M18 8h1a4 4 0 0 1 0 8h-1"/>',
  // Phase 2.3：加尺寸/版型相關 icon（給 Oversize / 寬鬆版型用 — 取代錯誤的 shield-check）
  'maximize-2':    '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/>',
  'move':          '<polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="22"/>',
  'thumbs-up':     '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2h0a3.13 3.13 0 0 1 3 3.88Z"/>',
  'shirt':         '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
};

// 把 icon name 渲染成 inline SVG；不認識的 name（包含 emoji）fallback 成文字 span
function renderIcon(iconStr, size = 26, color = 'currentColor', strokeWidth = 2.1) {
  if (!iconStr) return '';
  const name = String(iconStr).trim().toLowerCase().replace(/^[:"'\s]+|[:"'\s]+$/g, '');
  const path = LUCIDE_ICONS[name];
  if (path) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;display:inline-block;vertical-align:middle;">${path}</svg>`;
  }
  // Fallback: 當作 emoji / 文字 render
  return `<span style="display:inline-flex;align-items:center;justify-content:center;font-size:${size}px;line-height:1;flex-shrink:0;">${iconStr}</span>`;
}

// ─── Normalize / apply fallbacks to sd ───────────────────────────────────────
function normalizeSd(raw) {
  const sd = raw || {};
  return {
    font:               sd.font               || 'Noto Sans TC',
    layout:             sd.layout             || 'POWER',
    feature_pos:        sd.feature_pos        || 'top-h',
    title_mode:         sd.title_mode         || 'stack',
    accent_chars:       sd.accent_chars  != null ? Number(sd.accent_chars)  : 1,
    scrim_dir:          sd.scrim_dir          || 'left',
    scrim_strength:     sd.scrim_strength != null ? Number(sd.scrim_strength) : 0.78,
    pill_style:         sd.pill_style         || 'split',
    title_stroke:       sd.title_stroke       || 'thick',
    title_stroke_color: sd.title_stroke_color || '#000000',
    title_glow:         sd.title_glow  != null ? Boolean(sd.title_glow)   : false,
    title_italic:       sd.title_italic != null ? Boolean(sd.title_italic) : false,
    letter_spacing:     sd.letter_spacing != null ? Number(sd.letter_spacing) : -2,
    bar_accent:         sd.bar_accent != null ? Boolean(sd.bar_accent)    : true,
    cta_pos:            sd.cta_pos            || 'bottom-left',
    badge_color:        sd.badge_color        || '#1A5C1A',
    deal_color:         sd.deal_color         || '#E65C00',
    big_title:          sd.big_title          || '精選',
    sub_title:          sd.sub_title          || '',
    tag_label:          sd.tag_label          || '',
    tag2_label:         sd.tag2_label         || '',
    deal_badge:         sd.deal_badge         || '',
    slogan:             sd.slogan             || '',
    promo_line:         sd.promo_line         || '',
    features:           Array.isArray(sd.features) ? sd.features : [],
    category:           sd.category           || '',
    aesthetic:          sd.aesthetic          || '',
    style_variant:      sd.style_variant != null ? Number(sd.style_variant) : 0,
    // ── Phase B：palette 所需，不能被吃掉 ──
    text_on_bg:         (sd.text_on_bg === 'dark' || sd.text_on_bg === 'light') ? sd.text_on_bg : 'light',
    primary_color:      sd.primary_color      || sd.badge_color || '#1A5C1A',
    // ── AI 直接指定元素顏色（hex）→ 無則走 palette 推導 ──
    title_color:        sd.title_color        || null,
    sub_color:          sd.sub_color          || null,
    feature_text_color: sd.feature_text_color || null,
    slogan_color:       sd.slogan_color       || null,
    // ── Phase C：產品位置 / 標題放大比 / 裝飾元素 ──
    product_side:       (sd.product_side === 'left' || sd.product_side === 'right') ? sd.product_side : 'right',
    title_scale:        (typeof sd.title_scale === 'number' && sd.title_scale >= 0.7 && sd.title_scale <= 1.8) ? sd.title_scale : 1.0,
    ornaments:          Array.isArray(sd.ornaments) ? sd.ornaments.slice(0, 4) : [],
    title_decoration:   ['quote','sparkle','asterisk','star','none'].includes(sd.title_decoration) ? sd.title_decoration : 'none',
    // ── HERO layout 專用 ──
    circular_badge:     sd.circular_badge || null,
    top_banner:         sd.top_banner     || null,
    hero_subtitle:      sd.hero_subtitle  || '',
    hero_text:          sd.hero_text      || '',
    hero_sub_text:      sd.hero_sub_text  || '',
    hero_caption:       sd.hero_caption   || '',
    hero_colors:        sd.hero_colors    || {},
    hero_scale:         (typeof sd.hero_scale === 'number') ? sd.hero_scale : 1.6,
    promo_strip:        sd.promo_strip    || null,
    brand_text:         sd.brand_text     || '',
    bg_color_base:      sd.bg_color_base  || '#F5F1E8',
    bg_color_accent:    sd.bg_color_accent|| '#8CC8E0',
    // ── Phase 1 variation 旋鈕（來自 Style 節點 deterministic 決定）──
    hero_position:      ['left-middle','left-top','left-upper'].includes(sd.hero_position) ? sd.hero_position : 'left-middle',
    confetti_count:     (typeof sd.confetti_count === 'number' && sd.confetti_count >= 3 && sd.confetti_count <= 7) ? sd.confetti_count : 5,
    palette_mood:       ['warm','cool','neutral','vibrant'].includes(sd.palette_mood) ? sd.palette_mood : 'neutral',
    // ── TECH / SPEC 共用欄位 ──
    spec_badge:         sd.spec_badge || null,
    // ── Phase 2：Category-fixed palette（3 張圖品牌一致性）──
    brand_primary:      sd.brand_primary      || '#1C2E3F',
    brand_accent:       sd.brand_accent       || '#4A9FB5',
    brand_text_dark:    sd.brand_text_dark    || '#1C2E3F',
    // ── Phase 3：HERO 5 系統 scheme（banner/brand/promo 色系統專屬）──
    hero_system:        sd.hero_system        || 'bubble',
    system_scheme:      sd.system_scheme      || null,
  };
}

// ═══════════════════════════════════════════════════════════════════════
// 🪪 Brand tag (SOKI嚴選) — 3 張圖（HERO/CLEAN/SPEC/TECH）全部統一用這個
// 位置右下、固定字級/色/letter-spacing，保證 3 張 pack 品牌識別一致
// ═══════════════════════════════════════════════════════════════════════
function buildBrandTag(sd, opts = {}) {
  if (!sd.brand_text) return '';
  // Phase 3：brand 色先讀 system scheme，次 opts.onDark fallback
  const scheme = sd.system_scheme;
  const onDark = Boolean(scheme?.on_dark || opts.onDark);
  const color = (scheme && scheme.brand_color) || (onDark ? '#E8EAED' : '#888888');
  return `<div style="position:absolute;bottom:42px;right:42px;font-size:22px;font-weight:700;letter-spacing:4px;color:${color};font-family:'Noto Sans TC',sans-serif;z-index:28;opacity:0.85;">${esc(sd.brand_text)}</div>`;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

/** Escape HTML special chars */
function esc(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Convert #rrggbb to "r,g,b" */
function hexToRgb(hex) {
  const h = String(hex).replace('#', '');
  const r = parseInt(h.substring(0, 2), 16) || 0;
  const g = parseInt(h.substring(2, 4), 16) || 0;
  const b = parseInt(h.substring(4, 6), 16) || 0;
  return `${r},${g},${b}`;
}

// ─── Palette (derive all colors from text_on_bg) ─────────────────────────────
// AI 在 Style 節點決定 text_on_bg ('dark' = 深字配淺背景 / 'light' = 白字配暗背景)
// 渲染時所有元素都從這裡取色，確保全局一致。
function buildPalette(sd) {
  const darkText = sd.text_on_bg === 'dark';
  return {
    darkText,
    // Title / 副標 / slogan 主色
    textFill:       darkText ? '#1A1A1A' : '#FFFFFF',
    textFillSub:    darkText ? '#2E2E2E' : '#FFFFFF',
    // Title 柔和陰影（替代硬描邊，給可愛/淺色美學用）
    softShadowDark: '0 2px 10px rgba(255,255,255,.75),0 1px 2px rgba(255,255,255,.9)',
    softShadowLite: '0 3px 12px rgba(0,0,0,.75),0 1px 2px rgba(0,0,0,.9)',
    titleShadow:    darkText ? '0 2px 10px rgba(255,255,255,.75),0 1px 2px rgba(255,255,255,.9)' : '0 3px 12px rgba(0,0,0,.75),0 1px 2px rgba(0,0,0,.9)',
    subShadow:      darkText ? '0 1px 4px rgba(255,255,255,.65)' : '0 2px 6px rgba(0,0,0,.7)',
    // Pill / tag 底色 + 文字色
    pillBg:         darkText ? 'rgba(255,255,255,.92)' : 'rgba(0,0,0,.80)',
    pillBorder:     darkText ? `1.5px solid rgba(0,0,0,.10)` : `1.5px solid rgba(255,255,255,.22)`,
    pillText:       darkText ? '#1A1A1A' : '#FFFFFF',
    pillShadow:     darkText ? '0 3px 14px rgba(0,0,0,.15)' : '0 3px 12px rgba(0,0,0,.55)',
    // Slogan 微膠囊
    sloganBg:       darkText ? 'rgba(255,255,255,.72)' : 'rgba(0,0,0,.50)',
    sloganText:     darkText ? '#1A1A1A' : '#FFFFFF',
    sloganShadow:   darkText ? '0 1px 3px rgba(255,255,255,.6)' : '0 1px 4px rgba(0,0,0,.8)',
    // Tag2 輪廓膠囊（nav badge）
    tag2Border:     darkText ? `1.5px solid #1A1A1A` : `1.5px solid rgba(255,255,255,.85)`,
    tag2Text:       darkText ? '#1A1A1A' : '#FFFFFF',
    tag2Bg:         darkText ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.55)',
  };
}

// ─── Title stroke CSS ─────────────────────────────────────────────────────────
// 深字模式（text_on_bg=dark）：硬描邊會很醜，降級或關掉
// 淺字模式：維持原本粗描邊
function buildStrokeCSS(sd) {
  const sc = sd.title_stroke_color;
  const bc = sd.badge_color;
  const darkText = sd.text_on_bg === 'dark';
  // 深字模式：強制用細描邊或不描邊
  const effStroke = darkText && sd.title_stroke === 'thick' ? 'thin'
                  : darkText && sd.title_stroke === 'medium' ? 'thin'
                  : sd.title_stroke;
  switch (effStroke) {
    case 'thick':  return `-webkit-text-stroke:7px ${sc};paint-order:stroke fill;`;
    case 'medium': return `-webkit-text-stroke:4px ${sc};paint-order:stroke fill;`;
    case 'thin':   return `-webkit-text-stroke:${darkText ? 1 : 2}px ${sc};paint-order:stroke fill;`;
    case 'neon':   return `-webkit-text-stroke:3px ${bc};paint-order:stroke fill;`;
    case 'none':   return '';
    default:       return '';
  }
}

// ─── Title glow/shadow filter CSS ────────────────────────────────────────────
// 深字模式用柔和白色光暈；淺字模式用深色陰影
function buildGlowCSS(sd) {
  const darkText = sd.text_on_bg === 'dark';
  const br = hexToRgb(sd.badge_color);
  if (sd.title_glow) {
    return `filter:drop-shadow(0 0 30px rgba(${br},.80)) drop-shadow(${darkText ? '2px 3px 8px rgba(255,255,255,.7)' : '4px 6px 14px rgba(0,0,0,.95)'});`;
  }
  return darkText
    ? `filter:drop-shadow(0 3px 8px rgba(255,255,255,.55)) drop-shadow(0 1px 2px rgba(0,0,0,.25));`
    : `filter:drop-shadow(4px 6px 10px rgba(0,0,0,.95));`;
}

// ─── Scrim HTML ───────────────────────────────────────────────────────────────
function buildScrim(dir, strength) {
  const sf  = strength.toFixed(3);
  const sf2 = (strength * 0.45).toFixed(3);

  const wrap = (grad) =>
    `<div style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:1;background:${grad};"></div>`;

  switch (dir) {
    case 'left':
      return wrap(`linear-gradient(to right,rgba(0,0,0,${sf}) 0%,rgba(0,0,0,${sf}) 40%,rgba(0,0,0,${sf2}) 70%,rgba(0,0,0,0) 100%)`);
    case 'bottom':
      return wrap(`linear-gradient(to top,rgba(0,0,0,${sf}) 0%,rgba(0,0,0,${sf}) 35%,rgba(0,0,0,${sf2}) 65%,rgba(0,0,0,0) 100%)`);
    case 'diagonal':
      return wrap(`linear-gradient(145deg,rgba(0,0,0,${sf}) 0%,rgba(0,0,0,${sf2}) 55%,rgba(0,0,0,0) 100%)`);
    case 'double':
      return wrap(`linear-gradient(to right,rgba(0,0,0,${sf}) 0%,rgba(0,0,0,${sf}) 40%,rgba(0,0,0,${sf2}) 70%,rgba(0,0,0,0) 100%)`) +
             wrap(`linear-gradient(to top,rgba(0,0,0,${sf}) 0%,rgba(0,0,0,${sf}) 30%,rgba(0,0,0,${sf2}) 60%,rgba(0,0,0,0) 100%)`);
    case 'none':
    default:
      return '';
  }
}

// ─── Left accent bar ──────────────────────────────────────────────────────────
function buildBarAccent(sd) {
  if (!sd.bar_accent) return '';
  const bc = sd.badge_color;
  const br = hexToRgb(bc);
  return `<div style="position:absolute;left:0;top:0;width:7px;height:100%;background:${bc};box-shadow:0 0 18px 3px rgba(${br},.70);z-index:10;border-radius:0 4px 4px 0;"></div>`;
}

// ─── Ornaments renderer ─────────────────────────────────────────────────────
// AI 可在 4 個角落放裝飾元素（emoji 或字符），尺寸有 small/medium/large
// ornaments: [{ icon: "🐾", pos: "tl"|"tr"|"bl"|"br", size: "small"|"medium"|"large", rotation?: -30 to 30 }]
function buildOrnaments(sd) {
  if (!Array.isArray(sd.ornaments) || sd.ornaments.length === 0) return '';
  const SLOTS = {
    tl: { top: '28px', left: '32px',  right: 'auto',   bottom: 'auto'   },
    tr: { top: '28px', right: '32px', left: 'auto',    bottom: 'auto'   },
    bl: { bottom: '36px', left: '32px',  top: 'auto', right: 'auto'   },
    br: { bottom: '36px', right: '32px', top: 'auto', left: 'auto'    },
  };
  const SIZES = { small: 42, medium: 64, large: 96 };
  return sd.ornaments.map(o => {
    if (!o || typeof o !== 'object') return '';
    const icon = o.icon || '';
    if (!icon) return '';
    const slot = SLOTS[o.pos] || SLOTS.tl;
    const size = SIZES[o.size] || SIZES.medium;
    const rot  = (typeof o.rotation === 'number' && o.rotation >= -45 && o.rotation <= 45) ? o.rotation : 0;
    const posStyle = Object.entries(slot).map(([k,v]) => `${k}:${v}`).join(';');
    return `<div style="position:absolute;${posStyle};font-size:${size}px;line-height:1;transform:rotate(${rot}deg);z-index:15;filter:drop-shadow(0 2px 6px rgba(0,0,0,.25));pointer-events:none;">${esc(icon)}</div>`;
  }).join('\n');
}

// ─── Badge / tag row ──────────────────────────────────────────────────────────
// Tag1: 實心膠囊用 badge_color（AI 挑的）+ 反差文字
// Tag2: 輪廓膠囊，用 palette 的 tag2 配色
function buildBadgeRow(sd) {
  const p = buildPalette(sd);
  const bc = sd.badge_color;
  // tag1 文字色：如果 badge_color 是淺色（深字模式通常 AI 給淺色 badge），用深字
  const tag1Text = p.darkText ? '#1A1A1A' : '#FFFFFF';
  let inner = '';
  if (sd.tag_label) {
    inner += `<span style="background:${bc};color:${tag1Text};font-size:21px;font-weight:700;padding:6px 18px;border-radius:20px;letter-spacing:1px;box-shadow:${p.pillShadow};font-family:'Noto Sans TC',sans-serif;">${esc(sd.tag_label)}</span>`;
  }
  if (sd.tag2_label) {
    inner += `<span style="background:${p.tag2Bg};border:${p.tag2Border};color:${p.tag2Text};font-size:20px;font-weight:600;padding:5px 15px;border-radius:20px;letter-spacing:1px;font-family:'Noto Sans TC',sans-serif;">${esc(sd.tag2_label)}</span>`;
  }
  if (!inner) return '';
  return `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">${inner}</div>`;
}

// ─── Deal badge ───────────────────────────────────────────────────────────────
function buildDealBadge(sd) {
  if (!sd.deal_badge) return '';
  const dc = sd.deal_color;
  const dr = hexToRgb(dc);
  return `<div style="display:inline-flex;align-items:center;margin-top:10px;">
    <span style="background:${dc};color:#fff;font-size:24px;font-weight:900;padding:8px 22px;border-radius:8px;letter-spacing:1px;box-shadow:0 4px 14px rgba(${dr},.55);">${esc(sd.deal_badge)}</span>
  </div>`;
}

// ─── Single pill ──────────────────────────────────────────────────────────────
// mode: 'normal' = min-width 240px | 'wide' = stretch full container width
function buildPill(sd, feat, mode) {
  const bc   = sd.badge_color;
  const br   = hexToRgb(bc);
  const icon = feat.icon != null ? String(feat.icon) : '✦';
  const text = feat.text != null ? String(feat.text) : '';
  const wide = mode === 'wide';
  const W    = wide ? 'width:100%;' : 'min-width:220px;';

  switch (sd.pill_style) {
    case 'split':
      return `<div style="display:flex;align-items:stretch;${W}height:72px;border-radius:14px;overflow:hidden;box-shadow:0 6px 22px rgba(0,0,0,.72);">
        <div style="flex-shrink:0;width:72px;background:${bc};display:flex;align-items:center;justify-content:center;box-shadow:inset -3px 0 10px rgba(0,0,0,.30);">${renderIcon(icon, 32, '#ffffff', 2.2)}</div>
        <div style="flex:1;background:rgba(18,18,18,.94);display:flex;align-items:center;padding:0 22px;color:#fff;font-size:30px;font-weight:700;letter-spacing:1px;">${esc(text)}</div>
      </div>`;

    case 'capsule':
      return `<div style="display:flex;align-items:center;gap:10px;${W}height:62px;background:rgba(0,0,0,.82);border:1.5px solid rgba(255,255,255,.28);border-radius:31px;padding:0 22px 0 16px;box-shadow:0 4px 16px rgba(0,0,0,.60);">
        ${renderIcon(icon, 26, '#ffffff', 2.2)}
        <span style="color:#fff;font-size:28px;font-weight:700;letter-spacing:1px;">${esc(text)}</span>
      </div>`;

    case 'badge':
      return `<div style="display:flex;align-items:center;gap:12px;${W}height:60px;background:rgba(0,0,0,.78);border-left:5px solid ${bc};border-radius:0 10px 10px 0;padding:0 18px 0 16px;box-shadow:0 4px 14px rgba(0,0,0,.55);">
        ${renderIcon(icon, 26, '#ffffff', 2.2)}
        <span style="color:#fff;font-size:26px;font-weight:700;letter-spacing:1px;">${esc(text)}</span>
      </div>`;

    default:
      return buildPill({ ...sd, pill_style: 'split' }, feat, mode);
  }
}

// ─── Features block ───────────────────────────────────────────────────────────
// pos:
//   'under-title' → vertical stack inline in content column, full width (default for POWER)
//   'right-center' → absolute right side, vertically centered (for CINEMATIC)
//   'top-r-small' → absolute top-right, small horizontal (use sparingly)
function buildFeatWrap(sd, pos) {
  if (!sd.features || sd.features.length === 0) return { html: '', isAbsolute: false };

  if (pos === 'under-title') {
    // 顏色根據 palette 自動決定 + 支援 text-only（無底框）
    const p = buildPalette(sd);
    // AI 可給 feature_text_color (hex) 覆蓋 palette
    const featColor = (typeof sd.feature_text_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(sd.feature_text_color))
      ? sd.feature_text_color : p.pillText;
    const pills = sd.features.slice(0,3).map(f => {
      const bc   = sd.badge_color;
      const icon = f.icon != null ? String(f.icon) : '✦';
      const text = f.text != null ? String(f.text) : '';
      switch (sd.pill_style) {
        case 'text-only':
          // 無底、無框、icon + 色字，靠 palette 陰影保證可讀
          return `<div style="display:flex;align-items:center;gap:10px;align-self:flex-start;padding:2px 4px;font-family:'Noto Sans TC',sans-serif;">
            ${renderIcon(icon, 24, featColor, 2.2)}
            <span style="color:${featColor};font-size:24px;font-weight:700;letter-spacing:1px;text-shadow:${p.subShadow};">${esc(text)}</span>
          </div>`;
        case 'capsule':
          return `<div style="display:flex;align-items:center;gap:8px;align-self:flex-start;height:48px;background:${p.pillBg};border:${p.pillBorder};border-radius:24px;padding:0 18px 0 14px;box-shadow:${p.pillShadow};">
            ${renderIcon(icon, 22, featColor, 2.2)}
            <span style="color:${featColor};font-size:22px;font-weight:700;letter-spacing:1px;font-family:'Noto Sans TC',sans-serif;">${esc(text)}</span>
          </div>`;
        case 'badge':
          return `<div style="display:flex;align-items:center;gap:10px;align-self:flex-start;height:48px;background:${p.pillBg};border-left:5px solid ${bc};border-radius:0 10px 10px 0;padding:0 16px 0 14px;box-shadow:${p.pillShadow};">
            ${renderIcon(icon, 22, featColor, 2.2)}
            <span style="color:${featColor};font-size:22px;font-weight:700;letter-spacing:1px;font-family:'Noto Sans TC',sans-serif;">${esc(text)}</span>
          </div>`;
        default: // split
          return `<div style="display:flex;align-items:stretch;align-self:flex-start;height:52px;border-radius:12px;overflow:hidden;box-shadow:${p.pillShadow};">
            <div style="flex-shrink:0;width:52px;background:${bc};display:flex;align-items:center;justify-content:center;">${renderIcon(icon, 26, '#ffffff', 2.2)}</div>
            <div style="background:${p.pillBg};display:flex;align-items:center;padding:0 18px;color:${featColor};font-size:23px;font-weight:700;letter-spacing:1px;font-family:'Noto Sans TC',sans-serif;">${esc(text)}</div>
          </div>`;
      }
    }).join('\n');
    return {
      html: `<div style="display:flex;flex-direction:column;gap:${sd.pill_style === 'text-only' ? 6 : 8}px;margin:10px 0 8px 0;align-items:flex-start;">${pills}</div>`,
      isAbsolute: false,
    };
  }

  if (pos === 'right-center') {
    // Absolute right side, vertically centered — for CINEMATIC layout
    const pills = sd.features.slice(0,3).map(f => buildPill(sd, f, 'normal')).join('\n');
    return {
      html: `<div style="position:absolute;right:22px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:14px;align-items:flex-end;z-index:20;">${pills}</div>`,
      isAbsolute: true,
    };
  }

  if (pos === 'top-r-small') {
    // Small horizontal row at top-right (only for CINEMATIC with clean top area)
    const pills = sd.features.slice(0,3).map(f => buildPill(sd, f, 'normal')).join('\n');
    return {
      html: `<div style="position:absolute;top:28px;right:22px;display:flex;flex-direction:row;gap:10px;align-items:center;z-index:20;">${pills}</div>`,
      isAbsolute: true,
    };
  }

  // fallback: under-title
  return buildFeatWrap(sd, 'under-title');
}

// ─── Title rendering ──────────────────────────────────────────────────────────
function buildTitle(sd) {
  const chars  = Array.from(sd.big_title);
  const n      = chars.length;
  const ac     = Math.min(Math.max(sd.accent_chars, 0), n);
  const bc     = sd.badge_color;

  const strokeCSS = buildStrokeCSS(sd);
  const glowCSS   = buildGlowCSS(sd);
  const italicCSS = sd.title_italic ? 'font-style:italic;' : '';
  const ls        = sd.letter_spacing;

  const accentSpan = (ch) => `<span style="color:${bc};">${esc(ch)}</span>`;
  const normalSpan = (ch) => `<span>${esc(ch)}</span>`;

  function wrapGroup(arr, startGlobalIdx) {
    return arr.map((ch, i) =>
      (startGlobalIdx + i) < ac ? accentSpan(ch) : normalSpan(ch)
    ).join('');
  }

  // Common line style builder — 優先用 AI 指定的 title_color，否則用 palette
  const pal = buildPalette(sd);
  const titleFill = (typeof sd.title_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(sd.title_color)) ? sd.title_color : pal.textFill;
  const lineStyle = (fs) =>
    `display:block;font-weight:900;color:${titleFill};line-height:1.02;letter-spacing:${ls}px;${strokeCSS}${glowCSS}${italicCSS}font-size:${fs}px;`;

  // ── stack ──
  if (sd.title_mode === 'stack') {
    let lines;
    if (n <= 2) {
      lines = [chars];
    } else if (n <= 6) {
      const half = Math.ceil(n / 2);
      lines = [chars.slice(0, half), chars.slice(half)];
    } else {
      const third = Math.ceil(n / 3);
      lines = [chars.slice(0, third), chars.slice(third, third * 2), chars.slice(third * 2)];
    }

    // 文字欄寬 360，ZCOOL 中文字寬約 1em。保守算：max chars_per_line × fs ≤ 355
    // n=2 單行：fs ≤ 355 → 安全 baseFs=180 允許最大 scale 1.25
    // n=4 雙行(2字/行)：2*fs ≤ 355 → fs ≤ 177 → baseFs=150 允許 1.15
    // n=6 三行(2字/行)：同 n=4 邏輯 → baseFs=130 允許 1.05
    const baseFs = n <= 2 ? 180 : n <= 4 ? 150 : n <= 6 ? 125 : 105;
    const maxScale = n <= 2 ? 1.30 : n <= 4 ? 1.15 : n <= 6 ? 1.05 : 0.95;
    const safeScale = Math.min(Math.max(sd.title_scale || 1.0, 0.75), maxScale);
    const fs = Math.round(baseFs * safeScale);

    // title_decoration：包住第一行的手寫裝飾（quote/sparkle/asterisk/star）
    const decoMap = {
      quote:    { before: '「', after: '」' },
      sparkle:  { before: '✨ ', after: ' ✨' },
      asterisk: { before: '* ', after: ' *' },
      star:     { before: '⭐ ', after: ' ⭐' },
    };
    const deco = decoMap[sd.title_decoration] || null;

    let charIdx = 0;
    const linesHTML = lines.map((line, lineIdx) => {
      const inner = wrapGroup(line, charIdx);
      charIdx += line.length;
      // 只有第一行套裝飾（避免多行變亂）
      const decorated = (deco && lineIdx === 0)
        ? `<span style="opacity:0.7;font-size:0.8em;vertical-align:0.1em;">${esc(deco.before)}</span>${inner}<span style="opacity:0.7;font-size:0.8em;vertical-align:0.1em;">${esc(deco.after)}</span>`
        : inner;
      return `<span style="${lineStyle(fs)}">${decorated}</span>`;
    }).join('\n');

    return `<div style="display:flex;flex-direction:column;gap:0;">${linesHTML}</div>`;
  }

  // ── hero ──
  if (sd.title_mode === 'hero') {
    // Guard: if only 1 char total, fall back to stack (hero needs ≥2 chars to make sense)
    if (n < 2) return buildTitle({ ...sd, title_mode: 'stack' });
    const acGroup  = chars.slice(0, ac);
    const remGroup = chars.slice(ac);
    // Sizes tuned to leave room for feature pills below: 210px hero + 95px rest
    const heroLine = `<div style="${lineStyle(210)}">${acGroup.map(accentSpan).join('')}</div>`;
    const remLine  = remGroup.length
      ? `<div style="${lineStyle(95)}">${remGroup.map(normalSpan).join('')}</div>`
      : '';
    return `<div style="display:flex;flex-direction:column;gap:0;">${heroLine}${remLine}</div>`;
  }

  // ── duo ──
  if (sd.title_mode === 'duo') {
    const half       = Math.ceil(n / 2);
    const firstHalf  = chars.slice(0, half);
    const secondHalf = chars.slice(half);

    const ctxStyle  = `display:block;font-weight:700;color:#fff;opacity:0.65;font-size:100px;letter-spacing:6px;${italicCSS}`;
    const nameStyle = lineStyle(200);

    const ctxHTML  = `<span style="${ctxStyle}">${firstHalf.map(normalSpan).join('')}</span>`;
    const nameHTML = `<span style="${nameStyle}">${secondHalf.map((ch, i) => i < ac ? accentSpan(ch) : normalSpan(ch)).join('')}</span>`;

    return `<div style="display:flex;flex-direction:column;gap:4px;">${ctxHTML}${nameHTML}</div>`;
  }

  // fallback to stack
  return buildTitle({ ...sd, title_mode: 'stack' });
}

// ─── Sub-title ────────────────────────────────────────────────────────────────
function buildSubTitle(sd) {
  if (!sd.sub_title) return '';
  const bc = sd.badge_color;
  return `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
    <div style="width:4px;height:1.5em;background:${bc};border-radius:2px;flex-shrink:0;box-shadow:0 0 8px rgba(0,0,0,.4);"></div>
    <span style="color:${(typeof sd.sub_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(sd.sub_color)) ? sd.sub_color : buildPalette(sd).textFillSub};font-size:26px;font-weight:600;line-height:1.35;text-shadow:${buildPalette(sd).subShadow};font-family:'Noto Sans TC',sans-serif;">${esc(sd.sub_title)}</span>
  </div>`;
}

// ─── Deco line ────────────────────────────────────────────────────────────────
function buildDecoLine(bc) {
  return `<div style="display:flex;align-items:center;gap:8px;margin:10px 0 8px 0;">
    <div style="width:100px;height:3px;background:${bc};border-radius:2px;"></div>
    <div style="width:18px;height:3px;background:rgba(255,255,255,.35);border-radius:2px;"></div>
  </div>`;
}

// ─── Slogan ───────────────────────────────────────────────────────────────────
function buildSlogan(sd) {
  if (!sd.slogan) return '';
  const bc = sd.badge_color;
  const br = hexToRgb(bc);
  const p = buildPalette(sd);
  const sloColor = (typeof sd.slogan_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(sd.slogan_color)) ? sd.slogan_color : p.sloganText;
  return `<div style="display:inline-block;color:${sloColor};font-size:24px;font-weight:700;letter-spacing:1.5px;margin-top:8px;padding:4px 0 4px 14px;border-left:4px solid ${bc};text-shadow:${p.sloganShadow};font-family:'Noto Sans TC',sans-serif;max-width:100%;">${esc(sd.slogan)}</div>`;
}

// ─── Promo bar ────────────────────────────────────────────────────────────────
// 用戶決定：底部黑條 promo 永遠不顯示（視覺髒、資訊重要性低）
// sd.promo_line 保留做後續延伸（可能用 overlay 文字）但這裡一律不渲染
function buildPromoBar(sd) {
  return '';
}

// ═══════════════════════════════════════════════════════════════════════════════
// LAYOUT ASSEMBLERS
// ═══════════════════════════════════════════════════════════════════════════════

// ─── POWER layout ─────────────────────────────────────────────────────────────
function buildPowerLayout(sd) {
  const bc        = sd.badge_color;
  const br        = hexToRgb(bc);

  const scrimHTML  = buildScrim(sd.scrim_dir, sd.scrim_strength);
  const barHTML    = buildBarAccent(sd);
  const badgeHTML  = buildBadgeRow(sd);
  const subHTML    = buildSubTitle(sd);
  const decoHTML   = buildDecoLine(bc);
  const titleHTML  = buildTitle(sd);
  const sloganHTML = buildSlogan(sd);
  const dealHTML   = buildDealBadge(sd);
  const promoHTML  = buildPromoBar(sd);

  // Features ALWAYS go under-title in POWER layout
  const featHTML = buildFeatWrap(sd, 'under-title').html;

  const sepHTML = sd.product_side === 'left'
    ? `<div style="position:absolute;right:48px;top:108px;width:470px;height:2px;background:linear-gradient(to left,${bc},rgba(${br},0));z-index:10;"></div>`
    : `<div style="position:absolute;left:48px;top:108px;width:470px;height:2px;background:linear-gradient(to right,${bc},rgba(${br},0));z-index:10;"></div>`;

  // cta_pos: where slogan + deal badge go
  const ctaPos = (sd.cta_pos || 'bottom-left').toLowerCase();

  // CTA block (slogan + deal)
  const ctaInline = `<div style="display:flex;flex-direction:column;gap:6px;">${sloganHTML}${dealHTML}</div>`;

  // top-right CTA: absolute positioned over product area
  const ctaTopRight = ctaPos === 'top-right'
    ? `<div style="position:absolute;top:110px;right:22px;z-index:25;display:flex;flex-direction:column;align-items:flex-end;gap:8px;max-width:360px;">
        ${sloganHTML}${dealHTML}
      </div>`
    : '';

  return `
${scrimHTML}
${barHTML}
<div style="position:absolute;top:36px;${sd.product_side === 'left' ? 'right:40px' : 'left:40px'};z-index:20;">${badgeHTML}</div>
${sepHTML}
${ctaTopRight}
${buildOrnaments(sd)}
<div class="content" style="position:absolute;${sd.product_side === 'left' ? 'right:40px' : 'left:40px'};top:116px;width:360px;bottom:56px;z-index:20;display:flex;flex-direction:column;justify-content:space-between;">
  <div style="display:flex;flex-direction:column;gap:8px;">
    ${titleHTML}
    ${subHTML}
  </div>
  <div style="display:flex;flex-direction:column;">
    ${featHTML}
  </div>
  <div style="display:flex;flex-direction:column;gap:8px;">
    ${sloganHTML}
    ${dealHTML}
  </div>
</div>
${promoHTML}`;
}

// ─── CINEMATIC layout ──────────────────────────────────────────────────────────
function buildCinematicLayout(sd) {
  // For CINEMATIC default scrim is bottom; if AI sent 'left' for cinematic, override to 'bottom'
  const scrimDir = (sd.scrim_dir === 'left') ? 'bottom' : sd.scrim_dir;

  const scrimHTML  = buildScrim(scrimDir, sd.scrim_strength);
  const badgeHTML  = buildBadgeRow(sd);
  const titleHTML  = buildTitle(sd);
  const sloganHTML = buildSlogan(sd);
  const dealHTML   = buildDealBadge(sd);
  const promoHTML  = buildPromoBar(sd);

  // CINEMATIC: features right-center by default (right side, vertically centered)
  // or top-r-small if explicitly set
  const cinFeatPos = sd.feature_pos === 'top-r-small' ? 'top-r-small' : 'right-center';
  const featHTML = buildFeatWrap(sd, cinFeatPos).html;

  const subInline = sd.sub_title
    ? `<span style="color:rgba(255,255,255,.82);font-size:26px;font-weight:400;margin-left:14px;align-self:center;">${esc(sd.sub_title)}</span>`
    : '';

  return `
${scrimHTML}
<div style="position:absolute;top:30px;left:22px;z-index:20;">${badgeHTML}</div>
${featHTML}
<div style="position:absolute;bottom:74px;left:22px;width:650px;z-index:20;display:flex;flex-direction:column;gap:6px;">
  <div style="display:flex;align-items:flex-end;flex-wrap:wrap;">${dealHTML}${subInline}</div>
  ${titleHTML}
  ${sloganHTML}
</div>
${promoHTML}`;
}

// ─── CARD layout ──────────────────────────────────────────────────────────────
// v3：重新組織視覺層次 — 讀圖路徑「tag → 標題 → 副標 → 特點 → slogan/deal」
// 不畫白框/黑框，用 palette 自適應顏色
function buildCardLayout(sd) {
  const scrimHTML  = buildScrim(sd.scrim_dir, sd.scrim_strength);
  const badgeHTML  = buildBadgeRow(sd);
  const subHTML    = buildSubTitle(sd);
  const titleHTML  = buildTitle(sd);
  const sloganHTML = buildSlogan(sd);
  const dealHTML   = buildDealBadge(sd);
  const featHTML   = buildFeatWrap(sd, 'under-title').html;

  // 產品在左 → 文字靠右；產品在右 → 文字靠左
  // 文字欄 left:40 width:360（end=400），產品從 x=420 起算，中間 20px 安全緩衝
  const textPos = sd.product_side === 'left'
    ? 'right:40px'
    : 'left:40px';
  const ornaHTML = buildOrnaments(sd);

  return `
${scrimHTML}
${ornaHTML}
<div style="position:absolute;${textPos};top:64px;width:360px;bottom:64px;display:flex;flex-direction:column;justify-content:space-between;z-index:20;">
  <div style="display:flex;flex-direction:column;gap:10px;">
    ${badgeHTML}
    ${titleHTML}
    ${subHTML}
  </div>
  <div style="display:flex;flex-direction:column;">
    ${featHTML}
  </div>
  <div style="display:flex;flex-direction:column;gap:8px;">
    ${sloganHTML}
    ${dealHTML}
  </div>
</div>`;
}

// ═══════════════════════════════════════════════════════════════════════════════
// HERO LAYOUT (Taiwan Shopee main-image style)
// 區塊：[左上圓徽] [頂部 pipe banner] | [產品一側] [5 層文字另一側] | [底部促銷] [品牌]
// ═══════════════════════════════════════════════════════════════════════════════

function buildCircularBadge(sd) {
  const b = sd.circular_badge;
  if (!b || !b.text) return '';
  // Phase 3：badge 色從 system scheme 覆寫（各系統有專屬 badge 樣式）
  const scheme = sd.system_scheme;
  const bg    = (scheme && scheme.badge_bg)    || b.bg    || '#E15957';
  const color = (scheme && scheme.badge_color) || b.color || '#FFFFFF';
  return `<div style="position:absolute;top:24px;left:24px;width:108px;height:108px;border-radius:50%;background:${bg};display:flex;align-items:center;justify-content:center;box-shadow:0 4px 16px rgba(0,0,0,.22);z-index:30;transform:rotate(-6deg);">
    <div style="color:${color};font-size:24px;font-weight:900;line-height:1.15;text-align:center;letter-spacing:1px;font-family:'Noto Sans TC',sans-serif;">${esc(b.text).replace(/(.{2})/g,'$1<br>').replace(/<br>$/,'')}</div>
  </div>`;
}

function buildTopBanner(sd) {
  const tb = sd.top_banner;
  if (!tb || !Array.isArray(tb.segments) || tb.segments.length === 0) return '';
  // Phase 3：support_color 先讀 system scheme（深底系統用淺字），再 fallback tb 自身
  const scheme = sd.system_scheme;
  const supportColor = (scheme && scheme.top_banner_support) || tb.support_color || '#5E6B7A';
  const onDark = Boolean(scheme && scheme.on_dark);
  // 深底系統：黑色 shadow；淺底系統：白色 shadow
  const strongShadow = onDark
    ? 'text-shadow:0 0 10px rgba(0,0,0,.9),0 0 4px rgba(0,0,0,.8),0 2px 5px rgba(0,0,0,.7);'
    : 'text-shadow:0 0 6px #FFFFFF,0 0 3px #FFFFFF,0 0 10px rgba(255,255,255,.9);';
  // 深底系統：如果 key accent 太暗（亮度 < 50%），改用淺色（white）
  const brightnessOf = (hex) => {
    const h = String(hex || '').replace('#','');
    if (!/^[0-9A-Fa-f]{6}$/.test(h)) return 0.5;
    const r = parseInt(h.substring(0,2),16), g = parseInt(h.substring(4,6),16), b = parseInt(h.substring(2,4),16);
    return (r*0.299+g*0.587+b*0.114)/255;
  };
  const effectiveKey = (acc) => {
    if (!onDark) return acc || '#0D47A1';
    if (!acc) return '#FFFFFF';
    return brightnessOf(acc) < 0.55 ? '#FFFFFF' : acc;
  };
  const renderSeg = (s) => {
    if (typeof s === 'string') {
      return `<span style="white-space:nowrap;flex-shrink:0;color:${supportColor};font-size:22px;font-weight:800;letter-spacing:1px;${strongShadow}">${esc(s)}</span>`;
    }
    const keyCol = effectiveKey(s.accent);
    const keyHTML = s.key ? `<span style="color:${keyCol};font-size:28px;font-weight:900;letter-spacing:0.5px;${strongShadow}">${esc(s.key)}</span>` : '';
    const supHTML = s.support ? `<span style="color:${supportColor};font-size:22px;font-weight:700;letter-spacing:1px;margin-left:3px;${strongShadow}">${esc(s.support)}</span>` : '';
    return `<span style="white-space:nowrap;flex-shrink:0;">${keyHTML}${supHTML}</span>`;
  };
  const inner = tb.segments.filter(s => s && (typeof s === 'string' || s.key || s.support))
    .map(renderSeg)
    .join(`<span style="white-space:nowrap;flex-shrink:0;opacity:0.35;margin:0 12px;font-size:22px;font-weight:300;color:${supportColor};${strongShadow}">｜</span>`);
  return `<div style="position:absolute;top:54px;left:160px;right:220px;display:flex;justify-content:flex-start;align-items:center;white-space:nowrap;font-family:'Noto Sans TC',sans-serif;z-index:25;">${inner}</div>`;
}

function buildHeroTextStack(sd) {
  const c = sd.hero_colors || {};
  const scheme = sd.system_scheme;
  const heroEffect = (scheme && scheme.hero_effect) || 'soft-shadow';
  const onDark = Boolean(scheme && scheme.on_dark);
  // 4/24：on_dark 時 subtitle/caption 強制米白 — Style 給的灰藍 #5E6B7A 在 luxury 深紫背景會被吃光
  const subColor  = onDark ? '#FFF5E5' : (c.subtitle || '#5E6B7A');
  const mainColor = c.hero_main || sd.brand_text_dark || '#1C2E3F';
  const subHColor = c.hero_sub  || sd.brand_primary   || '#4A9FB5';
  const capColor  = onDark ? '#FFF5E5' : (c.caption || '#5E6B7A');

  // Phase 3.1：字級放大 175→220（2字）；爆款級視覺衝擊
  const heroText = sd.hero_text || '';
  const hn = Array.from(heroText).length;
  const heroBase = hn <= 2 ? 220 : hn === 3 ? 155 : hn === 4 ? 195 : hn <= 6 ? 130 : 100;
  const heroScale = Math.min(Math.max(sd.hero_scale || 1.6, 1.0), 2.0);
  // Phase 3.2：thick-outline（sport）6px 描邊讓視覺寬 +12px → base 與 max 同步縮 18% 避免超出容器
  const _effectScalePre = heroEffect === 'thick-outline' ? 0.82 : 1.0;
  const heroMax = heroBase * _effectScalePre;
  const heroFs = Math.min(Math.round(heroBase * heroScale * _effectScalePre), heroMax);

  // Phase 3.2：hero_effect — 金屬字用 drop-shadow 模擬描邊（對 CJK 邊緣更乾淨，無斷裂）
  // drop-shadow 在 8 個方向 offset 1px 可模擬 stroke 效果，跟 background-clip gradient 相容
  const metallicStroke = (color) => `
    filter:
      drop-shadow( 1.5px 0 0 ${color}) drop-shadow(-1.5px 0 0 ${color})
      drop-shadow( 0  1.5px 0 ${color}) drop-shadow( 0 -1.5px 0 ${color})
      drop-shadow( 1.2px  1.2px 0 ${color}) drop-shadow(-1.2px -1.2px 0 ${color})
      drop-shadow( 1.2px -1.2px 0 ${color}) drop-shadow(-1.2px  1.2px 0 ${color})
      drop-shadow(0 6px 14px rgba(0,0,0,.5)) drop-shadow(0 2px 3px rgba(0,0,0,.7));
  `.replace(/\s+/g, ' ').trim();

  const HERO_EFFECTS = {
    'metallic-gold': `
      background:linear-gradient(180deg,#FFF3CC 0%,#FFE089 18%,#D4A013 45%,#F5C843 60%,#B88530 85%,#7A5010 100%);
      -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;
      ${metallicStroke('#0A0520')}
    `,
    'metallic-cyan': `
      background:linear-gradient(180deg,#E8FFFF 0%,#7EF0FF 25%,#00E5FF 50%,#00ACC1 75%,#004D5C 100%);
      -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;
      ${metallicStroke('#051030')}
    `,
    'bold-coffee-gold': `
      color:${mainColor};
      -webkit-text-stroke:3px #FFF6D5;paint-order:stroke fill;
      filter:drop-shadow(0 5px 10px rgba(58,36,16,.4)) drop-shadow(0 2px 3px rgba(255,246,213,.6));
    `,
    'thick-outline': `
      color:${mainColor};
      -webkit-text-stroke:6px #FFFFFF;paint-order:stroke fill;
      filter:drop-shadow(0 5px 10px rgba(0,0,0,.35)) drop-shadow(0 2px 4px rgba(0,0,0,.5));
    `,
    'soft-shadow': `
      color:${mainColor};
      text-shadow:0 4px 16px rgba(0,0,0,.08),0 1px 0 rgba(255,255,255,.4);
    `,
  };
  const heroCSS = HERO_EFFECTS[heroEffect] || HERO_EFFECTS['soft-shadow'];

  // subtitle shadow 按 on_dark 選（深底黑陰影、淺底白光暈）
  const subtitleShadow = onDark
    ? 'text-shadow:0 0 8px rgba(0,0,0,.9),0 2px 4px rgba(0,0,0,.7);'
    : 'text-shadow:0 0 6px rgba(255,255,255,.85),0 2px 4px rgba(255,255,255,.6);';

  const subtitleHTML = sd.hero_subtitle
    ? `<div style="color:${subColor};font-size:34px;font-weight:700;letter-spacing:3px;line-height:1.3;margin:0 0 20px 0;padding:0;font-family:'Noto Sans TC',sans-serif;${subtitleShadow}">${esc(sd.hero_subtitle)}</div>`
    : '';

  // Hero 字塊：4+ 字折 2 行，≤3 字單行
  const heroChars = Array.from(sd.hero_text || '');
  const heroLines = heroChars.length >= 4
    ? [heroChars.slice(0, Math.ceil(heroChars.length/2)).join(''), heroChars.slice(Math.ceil(heroChars.length/2)).join('')]
    : [sd.hero_text || ''];
  const heroContent = heroLines.filter(l => l).map(l => esc(l)).join('<br>');
  const heroHTML = sd.hero_text
    ? `<div style="font-size:${heroFs}px;font-weight:900;line-height:1.45;letter-spacing:-1px;margin:0;padding:0;font-family:'Noto Sans TC','Microsoft JhengHei UI',sans-serif;${heroCSS}">${heroContent}</div>`
    : '';

  // sub_text 深底用純 accent 色、淺底用 accent 加白光
  const subTextShadow = onDark
    ? 'text-shadow:0 0 6px rgba(0,0,0,.7),0 2px 3px rgba(0,0,0,.5);'
    : 'text-shadow:0 0 4px rgba(255,255,255,.75),0 1px 2px rgba(255,255,255,.6);';
  const subTextHTML = sd.hero_sub_text
    ? `<div style="color:${subHColor};font-size:56px;font-weight:900;letter-spacing:8px;line-height:1.15;margin:22px 0 0 0;padding:0;font-family:'Noto Sans TC',sans-serif;${subTextShadow}white-space:nowrap;">${esc(sd.hero_sub_text)}</div>`
    : '';

  const captionShadow = onDark
    ? 'text-shadow:0 1px 3px rgba(0,0,0,.7);'
    : 'text-shadow:0 1px 2px rgba(255,255,255,.7);';
  const captionHTML = sd.hero_caption
    ? `<div style="color:${capColor};font-size:20px;font-weight:600;letter-spacing:1.5px;line-height:1.4;margin:20px 0 0 0;padding:0;font-family:'Noto Sans TC',sans-serif;${captionShadow}">${esc(sd.hero_caption)}</div>`
    : '';

  return `<div style="display:flex;flex-direction:column;align-items:flex-start;">${subtitleHTML}${heroHTML}${subTextHTML}${captionHTML}</div>`;
}

function buildPromoStrip(sd) {
  const ps = sd.promo_strip;
  if (!ps || !ps.enabled) return '';
  const scheme = sd.system_scheme;
  const bg    = (scheme && scheme.promo_bg)    || ps.bg    || '#4A9FB5';
  const color = (scheme && scheme.promo_color) || ps.color || '#FFFFFF';
  const shape = (scheme && scheme.promo_shape) || 'pill';
  const head  = ps.headline  ? `<span style="font-size:18px;font-weight:700;opacity:0.85;padding:2px 10px;background:rgba(255,255,255,.22);border-radius:10px;margin-right:12px;">${esc(ps.headline)}</span>` : '';
  const main  = ps.main_text ? `<span style="font-size:26px;font-weight:900;letter-spacing:1px;">${esc(ps.main_text)}</span>` : '';

  // Phase 3.1：ribbon 斜條樣式（參考蝦皮爆款）
  // ribbon = 斜 -6 度 + 左右尖角 + 陰影
  if (shape === 'ribbon') {
    const sideCss = sd.product_side === 'left' ? 'right:24px' : 'left:24px';
    return `<div style="position:absolute;bottom:80px;${sideCss};max-width:500px;padding:14px 36px 14px 28px;background:${bg};color:${color};clip-path:polygon(14px 0,100% 0,calc(100% - 14px) 100%,0 100%);transform:rotate(-4deg);box-shadow:0 6px 20px rgba(0,0,0,.35);display:flex;align-items:center;font-family:'Noto Sans TC',sans-serif;z-index:28;">${head}${main}</div>`;
  }

  // pill（原版）
  return `<div style="position:absolute;bottom:64px;${sd.product_side === 'left' ? 'right:40px' : 'left:40px'};max-width:500px;padding:14px 24px;background:${bg};color:${color};border-radius:14px;box-shadow:0 4px 18px rgba(0,0,0,.22);display:flex;align-items:center;font-family:'Noto Sans TC',sans-serif;z-index:28;">${head}${main}</div>`;
}

function buildBrandText(sd) {
  // Phase 2：HERO brand 跟 CLEAN/SPEC 統一 → 用 buildBrandTag（右下、#888、22px、ls 4）
  return buildBrandTag(sd);
}

// ─── CSS-drawn background + corner shapes（100% 精準對齊畫布邊緣） ─────
// AI 傳入 shapes: [{corner:"tl|tr|bl|br", color:"#hex", size:280-480}]
// 角落形狀強制為「1/4 圓 flush 對齊畫布邊框」，不會露邊
function buildHeroBackground(sd) {
  const bgBase = sd.bg_color_base || '#F5F1E8';
  // 全畫布純色底（覆蓋 Flux 生的 bg）
  const base = `<div style="position:absolute;top:0;left:0;width:100%;height:100%;background:${bgBase};z-index:1;"></div>`;

  // 角落 1/4 圓（shape corners 對齊畫布邊框）
  const shapes = Array.isArray(sd.shapes) ? sd.shapes : [];
  const corners = {
    tl: { top: '0', left: '0', br: '0 0 100% 0' }, // 圓角在右下
    tr: { top: '0', right: '0', br: '0 0 0 100%' },
    bl: { bottom: '0', left: '0', br: '0 100% 0 0' },
    br: { bottom: '0', right: '0', br: '100% 0 0 0' },
  };
  const shapesHTML = shapes.slice(0, 3).map(s => {
    if (!s || !corners[s.corner]) return '';
    const c = corners[s.corner];
    const size = Math.min(Math.max(s.size || 340, 200), 500);
    const color = (typeof s.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(s.color)) ? s.color : '#8CC8E0';
    const posCSS = Object.entries(c).filter(([k])=>k!=='br').map(([k,v])=>`${k}:${v}`).join(';');
    return `<div style="position:absolute;${posCSS};width:${size}px;height:${size}px;background:${color};border-radius:${c.br};z-index:2;"></div>`;
  }).join('\n');

  return base + '\n' + shapesHTML;
}

// ═══════════════════════════════════════════════════════════
// TECH layout — for 3C/電子 (dark bg, bilingual, feature icons, spec badge)
// ═══════════════════════════════════════════════════════════
function buildTechLayout(sd) {
  const side = sd.product_side === 'left' ? 'left' : 'right';
  const textLeft = side === 'left' ? 'right:40px' : 'left:40px';
  const c = sd.hero_colors || {};
  const englishColor = c.english_subtitle || '#9BB7D4';
  const subtitleColor = c.subtitle || '#B0BEC5';
  const mainColor  = c.hero_main || '#FFFFFF';
  const subColor   = c.hero_sub  || '#D4A013';
  const captionColor = c.caption || '#B0BEC5';
  const accent = sd.spec_badge?.color || '#D4A013';

  // ── English subtitle (top-left) ──
  const englishHTML = sd.english_subtitle
    ? `<div style="position:absolute;${textLeft};top:54px;color:${englishColor};font-size:18px;font-weight:600;letter-spacing:4px;font-family:'Noto Sans TC',sans-serif;z-index:25;">${esc(sd.english_subtitle)}</div>`
    : '';

  // ── Chinese hero text stack (big left-side text block) ──
  const heroChars = Array.from(sd.hero_text || '');
  const heroLines = heroChars.length >= 4
    ? [heroChars.slice(0, Math.ceil(heroChars.length/2)).join(''), heroChars.slice(Math.ceil(heroChars.length/2)).join('')]
    : [sd.hero_text || ''];
  const heroContent = heroLines.filter(l => l).map(l => esc(l)).join('<br>');
  const hn = heroChars.length;
  // TECH: 字較小（漸層+描邊+陰影視覺會加寬 20px+），留 safe margin
  const heroFs = hn <= 2 ? 150 : hn === 3 ? 100 : hn === 4 ? 140 : hn <= 6 ? 95 : 80;

  // TECH subtitle：Flux 賽博龐克背景有光束亮暗交錯 → 純灰文字會被亮處吃掉
  // 修：白字 + 黑描邊（CJK 友善）+ drop-shadow 二層，任何背景都能讀
  const subtitleHTML = sd.hero_subtitle
    ? `<div style="color:#FFFFFF;font-size:30px;font-weight:800;letter-spacing:3px;line-height:1;margin:0 0 22px 0;font-family:'Noto Sans TC',sans-serif;text-shadow:0 0 10px rgba(0,0,0,.95),0 2px 4px rgba(0,0,0,.85),0 0 20px rgba(0,0,0,.7);">${esc(sd.hero_subtitle)}</div>`
    : '';
  // TECH hero 永遠金屬漸層（設計意圖 = premium 感，Claude 選的 hero_main 當 fallback 色不影響 gradient）
  const mainGrad = 'linear-gradient(180deg, #9C6F14 0%, #E8B840 15%, #FFE070 35%, #FFF6D0 52%, #FFE070 68%, #E8B840 85%, #9C6F14 100%)';
  // 單一 element：background-clip gradient + 多重 drop-shadow filter 做乾淨描邊
  // drop-shadow 在 filter 層運作，讀取「渲染後的 gradient 文字」再繞上黑邊，不會吃 gradient
  // TECH 金字：純金色前層 + 深色後層 offset = 3D 浮凸（移除 stroke 因為會吃掉 CJK 筆畫造成髒）
  const heroHTML = sd.hero_text
    ? `<div style="position:relative;font-size:${heroFs}px;font-weight:900;line-height:0.95;letter-spacing:0;margin:0;font-family:'Noto Sans TC',sans-serif;">
        <div style="position:absolute;top:7px;left:7px;color:#050810;">${heroContent}</div>
        <div style="position:relative;color:#F5D76E;filter:drop-shadow(0 4px 10px rgba(0,0,0,0.5));">${heroContent}</div>
      </div>`
    : '';
  // Hero sub
  const subIsGold = /^#([ef][cd]|[fd][ae]|[9c][60])[0-9a-f]{4}$/i.test(subColor);
  const subGrad = subIsGold
    ? 'linear-gradient(180deg, #9C6F00 0%, #D4A030 20%, #FFE89A 40%, #FCDC75 55%, #B88530 80%, #6E4A10 100%)'
    : `linear-gradient(180deg, ${subColor} 0%, #FFFFFF 45%, ${subColor} 100%)`;
  // TECH hero_sub_text 也移除 stroke，純色 + 3D offset
  const subSolidColor = subIsGold ? '#F5D76E' : subColor;
  const subTextHTML = sd.hero_sub_text
    ? `<div style="position:relative;font-size:42px;font-weight:900;letter-spacing:8px;line-height:1;margin:24px 0 0 0;font-family:'Noto Sans TC',sans-serif;">
        <div style="position:absolute;top:4px;left:4px;color:#0A0F1A;">${esc(sd.hero_sub_text)}</div>
        <div style="position:relative;color:${subSolidColor};filter:drop-shadow(0 2px 6px rgba(0,0,0,0.5));">${esc(sd.hero_sub_text)}</div>
      </div>`
    : '';
  const captionHTML = sd.hero_caption
    ? `<div style="color:${captionColor};font-size:20px;font-weight:500;letter-spacing:1px;line-height:1.35;margin:22px 0 0 0;font-family:'Noto Sans TC',sans-serif;max-width:380px;">${esc(sd.hero_caption)}</div>`
    : '';

  const heroStackHTML = `<div style="position:absolute;${textLeft};top:140px;width:380px;display:flex;flex-direction:column;z-index:20;overflow:hidden;">${subtitleHTML}${heroHTML}${subTextHTML}${captionHTML}</div>`;

  // ── Features (3 icon+label) — Phase 2：label nowrap 徹底消除切字 bug ──
  // 容器寬 420（原 380）、label flex:1 + nowrap + overflow hidden + text-overflow ellipsis（極端長度才截斷）
  const features = Array.isArray(sd.features) ? sd.features.slice(0, 3) : [];
  const featureItems = features.map(f => `
    <div style="display:flex;align-items:center;gap:14px;">
      <div style="width:64px;height:64px;border-radius:50%;background:rgba(255,255,255,0.12);border:2px solid ${accent};display:flex;align-items:center;justify-content:center;flex-shrink:0;">${renderIcon(f.icon, 36, accent, 2.3)}</div>
      <span style="color:#E8EAED;font-size:24px;font-weight:800;letter-spacing:0.5px;line-height:1.15;font-family:'Noto Sans TC',sans-serif;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(f.label)}</span>
    </div>
  `).join('');
  const featuresHTML = features.length
    ? `<div style="position:absolute;${textLeft};top:640px;width:420px;display:flex;flex-direction:column;gap:20px;z-index:20;">${featureItems}</div>`
    : '';

  // ── Color swatches (bottom-left) ──
  const sw = Array.isArray(sd.color_swatches) ? sd.color_swatches.slice(0, 5) : [];
  const swatchHTML = sw.length
    ? `<div style="position:absolute;${textLeft};bottom:120px;display:flex;align-items:center;gap:8px;z-index:20;">
         <span style="color:#B0BEC5;font-size:14px;font-weight:600;letter-spacing:1.5px;font-family:'Noto Sans TC',sans-serif;margin-right:6px;">多色可選</span>
         ${sw.map(c => `<div style="width:20px;height:20px;border-radius:50%;background:${c};border:2px solid rgba(255,255,255,0.3);"></div>`).join('')}
       </div>`
    : '';

  // ── Spec badge (bottom-right) ──
  let specHTML = '';
  if (sd.spec_badge && sd.spec_badge.value) {
    const sb = sd.spec_badge;
    const specSide = side === 'left' ? 'left:40px' : 'right:40px';
    // Spec badge 也用金屬漸層 + 描邊，跟 hero 一致質感
    const sbIsGold = /^#([ef][cd]|[fd][ae]|[9c][60])[0-9a-f]{4}$/i.test(sb.color);
    const sbGrad = sbIsGold
      ? 'linear-gradient(180deg, #B88530 0%, #FFE89A 30%, #FFF6C2 50%, #E8C85A 70%, #8C5E14 100%)'
      : `linear-gradient(180deg, #FFFFFF 0%, ${sb.color} 50%, ${sb.color} 100%)`;
    const sbStroke = `-webkit-text-stroke:1.8px #0A0F1A;paint-order:stroke fill;filter:drop-shadow(0 3px 8px rgba(0,0,0,0.5));`;
    specHTML = `<div style="position:absolute;${specSide};bottom:220px;display:flex;align-items:baseline;gap:8px;background:rgba(0,0,0,0.35);padding:14px 24px;border-radius:12px;backdrop-filter:blur(8px);border:1px solid ${sb.color}60;z-index:26;">
      <span style="font-size:58px;font-weight:900;letter-spacing:-1px;line-height:1;font-family:'Noto Sans TC',sans-serif;background:${sbGrad};-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;${sbStroke}">${esc(sb.value)}</span>
      <span style="color:${sb.color};font-size:22px;font-weight:700;letter-spacing:1px;font-family:'Noto Sans TC',sans-serif;text-shadow:0 2px 4px rgba(0,0,0,0.6);">${esc(sb.unit)}</span>
    </div>`;
  }

  // ── Cert badge (very bottom-right) ──
  let certHTML = '';
  if (sd.cert_badge && sd.cert_badge.text) {
    const cb = sd.cert_badge;
    const certSide = side === 'left' ? 'left:40px' : 'right:40px';
    certHTML = `<div style="position:absolute;${certSide};bottom:48px;background:${cb.bg};color:${cb.color};font-size:14px;font-weight:700;letter-spacing:2px;padding:6px 14px;border-radius:4px;font-family:'Noto Sans TC',sans-serif;z-index:26;">${esc(cb.text)}</div>`;
  }

  // ── Promo strip (bottom-center-ish, matches HERO but darker contrast) ──
  const promoHTML = buildPromoStrip(sd);

  // Phase 2：TECH brand 統一走 buildBrandTag（onDark 模式）
  const brandHTML = buildBrandTag(sd, { onDark: true });

  return `
${englishHTML}
${heroStackHTML}
${featuresHTML}
${swatchHTML}
${specHTML}
${certHTML}
${promoHTML}
${brandHTML}`;
}

function buildHeroLayout(sd) {
  // BG + 角落形狀由 Sharp 精準繪製（在 ⑥ 節點），這邊只負責 UI overlay（透明底）
  const side = sd.product_side === 'left' ? 'left' : 'right';
  const textPos = side === 'left' ? 'right:40px' : 'left:40px';

  const badgeHTML   = buildCircularBadge(sd);
  const bannerHTML  = buildTopBanner(sd);
  const stackHTML   = buildHeroTextStack(sd);
  const promoHTML   = buildPromoStrip(sd);
  const brandHTML   = buildBrandText(sd);
  const ornaHTML    = buildOrnaments(sd);

  // ── Phase 1: hero_position 變化 top/bottom/justify 讓每張圖位置不一樣 ──
  // left-middle: 文字垂直置中（原本預設）
  // left-top:    文字靠頂部（留底部空間給促銷 strip）
  // left-upper:  介於中間跟頂部（上三分之一區）
  const HERO_POS_STYLE = {
    'left-middle': 'top:180px;bottom:160px;justify-content:center;',
    'left-top':    'top:140px;bottom:auto;height:auto;justify-content:flex-start;',
    'left-upper':  'top:150px;bottom:280px;justify-content:flex-start;',
  };
  const posStyle = HERO_POS_STYLE[sd.hero_position] || HERO_POS_STYLE['left-middle'];

  return `
${ornaHTML}
${badgeHTML}
${bannerHTML}
<div style="position:absolute;${textPos};${posStyle}width:380px;display:flex;flex-direction:column;z-index:20;overflow:hidden;">
  ${stackHTML}
</div>
${promoHTML}
${brandHTML}`;
}

// ═══════════════════════════════════════════════════════════════════════════════
// 張 2：CLEAN_LAYOUT（淨產品圖）— 蝦皮第 2-3 張常用的「純產品無干擾」版型
// Sharp 會畫近白底 + 去背產品，text_server 只負責頂部小標 + 右下品牌標
// ═══════════════════════════════════════════════════════════════════════════════
function buildCleanLayout(sd) {
  const title = sd.hero_text || sd.big_title || '';
  const subtitle = sd.hero_sub_text || sd.sub_title || '';
  // Phase 2.3：subtitle 改用 brand_accent（金）避免 title/subtitle 同色單調
  const accentColor = sd.brand_accent || '#D4A013';
  const textDark = sd.brand_text_dark || '#1C2E3F';

  return `
<div style="position:absolute;top:50px;left:0;right:0;text-align:center;z-index:20;font-family:'Noto Sans TC',sans-serif;">
  ${title ? `<div style="font-size:100px;font-weight:900;color:${textDark};letter-spacing:6px;line-height:0.95;white-space:nowrap;">${esc(title)}</div>` : ''}
  ${subtitle ? `<div style="font-size:34px;font-weight:700;color:${accentColor};letter-spacing:8px;margin-top:40px;line-height:1;white-space:nowrap;">${esc(subtitle)}</div>` : ''}
</div>
${buildBrandTag(sd)}
`;
}

// ═══════════════════════════════════════════════════════════════════════════════
// 張 3：SPEC_CARD_LAYOUT（規格卡）— 蝦皮「規格一覽」那張
// Sharp 會畫近白底 + 極簡角落形狀（無產品圖），text_server 輸出整張規格內容
// ═══════════════════════════════════════════════════════════════════════════════
function buildSpecCardLayout(sd) {
  // Phase 2.2 重排（SPEC 版型邏輯修正）
  //   主標 = 產品名（hero_sub_text 或 title）—「純棉短袖」
  //   副標 = 規格一覽
  //   中間 = 3 個 feature cells（icon 智能對映 → 多種 icon 不再全部 badge-check）
  //   下半 = [產品縮圖] + slogan 小字（hero_text 的賣點「超寬鬆」放圖下）
  //   右下 = SOKI嚴選

  let mainTitle = sd.hero_sub_text || '';
  if (!mainTitle) mainTitle = String(sd.title || '').substring(0, 6);
  mainTitle = mainTitle.replace(/\s+/g, '');

  const slogan = String(sd.hero_text || '').replace(/\s+/g, '');

  // Phase 2.4：icon 語意精準化 — 依「設計語言約定俗成」對映
  // 盾牌打勾（shield-check）= 認證/保固/安全（跟國際 UI 慣例一致）
  // 放大（maximize-2）= 尺寸/版型/Oversize
  // 愛心（heart）= 情感/情侶/家庭
  // 葉（leaf）= 天然/材質
  const iconForLabel = (label) => {
    const s = String(label).toLowerCase();
    // === 認證 / 保固 / 安全（盾牌打勾正確用法）===
    if (/保固|認證|safe|certified|三c認證|iec|國家認證|專利|原廠|官方/i.test(s)) return 'shield-check';
    // === 尺寸 / 版型 / 空間感 ===
    if (/寬鬆|版型|尺寸|oversize|加大|大版|鬆|寬/i.test(s))                      return 'maximize-2';
    // === 服飾類專用 ===
    if (/t恤|上衣|短袖|長袖|連帽|tshirt|tee/i.test(s))                           return 'shirt';
    // === 材質 / 纖維 / 天然 ===
    if (/純棉|有機|天然|棉|葉|natural|organic|cotton|環保|bamboo|麻|絲/i.test(s)) return 'leaf';
    // === 百搭 / 穿搭 / 時尚 ===
    if (/百搭|搭配|穿搭|時尚|潮流|stylish|fashion/i.test(s))                     return 'sparkles';
    // === 舒適 / 親膚 / 透氣 ===
    if (/透氣|舒適|親膚|柔|軟|breathable|舒爽/i.test(s))                         return 'smile';
    // === 情侶 / 同款 / 家庭 ===
    if (/男女|情侶|親子|同款|love|heart|家庭|family|couple/i.test(s))           return 'heart';
    // === 獎項 / 品質 / 高級 / 限定 ===
    if (/限定|限量|獨家|首發|精品|高級|premium|質感|精緻|award/i.test(s))        return 'award';
    // === 外貿 / 正版 / 授權（商業信任）===
    if (/外貿|正版|授權|official|authentic/i.test(s))                           return 'badge-check';
    // === 速度 / 快送 ===
    if (/快速|快充|zap|急|flash|閃/i.test(s))                                   return 'zap';
    // === 物流 / 免運 ===
    if (/免運|包郵|配送|vip|truck/i.test(s))                                    return 'truck';
    // === 熱銷 / 人氣 ===
    if (/熱銷|人氣|爆款|flame|hot|no\.?1|top|超值/i.test(s))                    return 'flame';
    // === 推薦 / 好評 ===
    if (/推薦|好評|star|好看|精選/i.test(s))                                    return 'star';
    // === 贈品 / 禮物 ===
    if (/禮|gift|贈/i.test(s))                                                  return 'gift';
    // === 優惠 / 折扣 ===
    if (/優惠|折扣|省|tag|special/i.test(s))                                    return 'tag';
    // === 防曬 / 夏 ===
    if (/防曬|陽|sun|夏|cool/i.test(s))                                         return 'sun';
    // === 保暖 / 冬 ===
    if (/保暖|冬|暖|warm/i.test(s))                                             return 'flame';
    // === 防水 ===
    if (/防水|waterproof|droplet/i.test(s))                                     return 'droplet';
    // === 新品 / 上市 ===
    if (/新品|上市|new|最新/i.test(s))                                          return 'sparkles';
    // 通用 fallback — 用 thumbs-up 比 check-circle 更有「推薦感」
    return 'thumbs-up';
  };

  let features = Array.isArray(sd.features) ? sd.features.slice(0, 3) : [];
  if (features.length === 0 && sd.top_banner && Array.isArray(sd.top_banner.segments)) {
    features = sd.top_banner.segments.slice(0, 3).map(s => {
      const label = (typeof s === 'string' ? s : `${s.key || ''}${s.support || ''}`).trim();
      return { icon: iconForLabel(label), label: label.substring(0, 6) };
    }).filter(f => f.label);
  } else if (features.length > 0) {
    // 已有 features 也套 icon 對映（覆蓋舊 icon 讓更準確）
    features = features.map(f => ({
      ...f,
      icon: f.icon && f.icon !== 'badge-check' ? f.icon : iconForLabel(f.label || f.text || ''),
    }));
  }

  // Phase 2.3：副標 / slogan 用 brand_accent（金色系），不再全部 primary
  // 讓 3 張圖的文字有 primary (navy) / accent (gold) 2 色對比，不再單色調
  const primary = sd.brand_primary || '#1C2E3F';
  const accentColor = sd.brand_accent || '#D4A013';
  const textDark = sd.brand_text_dark || '#1C2E3F';
  const accentR = hexToRgb(primary);  // icon 圓形用 primary
  const accent = primary;  // 相容舊變數名


  // 主標字數動態字級
  const mainChars = Array.from(mainTitle).length;
  const mainFs = mainChars <= 4 ? 100 : mainChars <= 5 ? 85 : mainChars <= 6 ? 72 : 62;

  // 3 icon cells
  const featureCells = features.map(f => `
    <div style="display:flex;flex-direction:column;align-items:center;gap:14px;padding:22px 10px;background:rgba(255,255,255,0.92);border-radius:20px;box-shadow:0 6px 20px rgba(0,0,0,0.08);border:1px solid rgba(${accentR},0.15);">
      <div style="width:74px;height:74px;border-radius:50%;background:${accent};display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(${accentR},0.35);flex-shrink:0;">
        ${renderIcon(f.icon, 40, '#FFFFFF', 2.3)}
      </div>
      <div style="font-size:22px;font-weight:800;color:${textDark};letter-spacing:0.5px;text-align:center;line-height:1.15;white-space:nowrap;">${esc(f.label || f.text || '')}</div>
    </div>
  `).join('');

  // Phase 2.6：slogan 從底部搬到 subtitle 下方當 tagline，讓下半部全部給大產品圖
  // （因使用者回饋產品還是太小，放大 PROD_SIZE 到 560 需要空間）
  // 這個 sloganHTML 改成 inline 放 title 區，不再 absolute bottom

  // Phase 2.6：slogan 搬到 subtitle 下方當 tagline（inline），features 往上壓，下半部全部給產品
  return `
<div style="position:absolute;top:40px;left:0;right:0;text-align:center;z-index:20;font-family:'Noto Sans TC',sans-serif;">
  ${mainTitle ? `<div style="font-size:${mainFs}px;font-weight:900;color:${textDark};letter-spacing:6px;line-height:1;white-space:nowrap;">${esc(mainTitle)}</div>` : ''}
  <div style="font-size:22px;font-weight:700;color:${accentColor};letter-spacing:8px;margin-top:14px;line-height:1;">規   格   一   覽</div>
  ${slogan ? `<div style="font-size:24px;font-weight:800;color:${accentColor};letter-spacing:4px;margin-top:8px;line-height:1;opacity:0.85;">${esc(slogan)}</div>` : ''}
</div>
${features.length > 0 ? `
<div style="position:absolute;top:220px;left:60px;right:60px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;z-index:20;">
  ${featureCells}
</div>` : ''}
${buildBrandTag(sd)}
`;
}

// ─── Full HTML page ───────────────────────────────────────────────────────────
function buildHTML(sd) {
  const fontEntry = FONTS[sd.font] || FONTS['Noto Sans TC'];
  const fontCSS   = fontEntry.css;
  const fontsUrl  = buildFontsUrl();

  let bodyContent;
  switch (sd.layout) {
    case 'HERO':      bodyContent = buildHeroLayout(sd);      break;
    case 'TECH':      bodyContent = buildTechLayout(sd);      break;
    case 'CINEMATIC': bodyContent = buildCinematicLayout(sd); break;
    case 'CARD':      bodyContent = buildCardLayout(sd);      break;
    case 'CLEAN':     bodyContent = buildCleanLayout(sd);     break;  // 張 2 淨圖
    case 'SPEC':      bodyContent = buildSpecCardLayout(sd);  break;  // 張 3 規格卡
    case 'POWER':
    default:          bodyContent = buildPowerLayout(sd);     break;
  }

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${fontsUrl}" rel="stylesheet">
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
html,body{width:1024px;height:1024px;overflow:hidden;background:transparent;}
body{font-family:${fontCSS},'Noto Sans TC',sans-serif;position:relative;}
.canvas{position:relative;width:1024px;height:1024px;overflow:hidden;background:transparent;}
</style>
</head>
<body>
<div class="canvas">
${bodyContent}
</div>
</body>
</html>`;
}

// ─── Puppeteer browser singleton ──────────────────────────────────────────────
let browserInstance = null;

async function getBrowser() {
  if (!browserInstance || !browserInstance.isConnected()) {
    const launchOpts = {
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--font-render-hinting=none',
      ],
    };
    if (process.env.PUPPETEER_EXECUTABLE_PATH) {
      launchOpts.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
    }
    browserInstance = await puppeteer.launch(launchOpts);
  }
  return browserInstance;
}

// ─── Render to PNG base64 ─────────────────────────────────────────────────────
async function renderPNG(sd) {
  const html    = buildHTML(sd);
  const browser = await getBrowser();
  const page    = await browser.newPage();
  try {
    await page.setViewport({ width: 1024, height: 1024, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);

    const buf = await page.screenshot({
      type:           'png',
      clip:           { x: 0, y: 0, width: 1024, height: 1024 },
      omitBackground: true,
    });

    return buf.toString('base64');
  } finally {
    await page.close();
  }
}

// ─── HTTP Server ──────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // GET /ping or / or /health (Render health check)
  if (req.method === 'GET' && (req.url === '/ping' || req.url === '/' || req.url === '/health')) {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('pong');
    return;
  }

  // POST /render
  if (req.method === 'POST' && req.url === '/render') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body);
        const sd      = normalizeSd(payload.sd);

        const pngBase64 = await renderPNG(sd);

        console.log(
          `✅ 渲染完成 layout=${sd.layout} font=${sd.font} title_mode=${sd.title_mode} feature_pos=${sd.feature_pos} pill=${sd.pill_style}`
        );

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ png_base64: pngBase64 }));
      } catch (err) {
        console.error('❌ 渲染失敗:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

const _PORT = process.env.PORT || 3001;
server.listen(_PORT, () => {
  console.log(`[text-server] listening on port ${_PORT}`);
});

// ─── Graceful shutdown ────────────────────────────────────────────────────────
async function shutdown() {
  console.log('\n⛔ 正在關閉...');
  if (browserInstance) {
    try { await browserInstance.close(); } catch (_) {}
  }
  server.close(() => process.exit(0));
}
process.on('SIGINT',  shutdown);
process.on('SIGTERM', shutdown);
