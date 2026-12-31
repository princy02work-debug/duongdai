import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  BookOpen, FileText, Headphones, Search, CheckCircle2, Circle,
  ChevronRight, ChevronDown, PanelLeftClose, PanelLeftOpen,
  Sun, Moon, LogOut, User, Play, Pause, RotateCcw, RotateCw,
  Repeat, ChevronUp, ZoomIn, ZoomOut, ChevronLeft, X, BookMarked,
  Check, Volume2, SkipBack, SkipForward, ShieldAlert,
  StickyNote, Trash2, Plus, MapPin, Edit3,
  Languages, BookmarkPlus, Bookmark, Loader2, Highlighter, VolumeX, GripHorizontal,
} from 'lucide-react';
import { loadCurriculum, BookItem, AudioTrack } from './data/loadCurriculum';
import {
  hasChineseChar,
  extractWordAndSentence,
  lookupOfflineDict,
  translateFreeOnline,
  lookupTaiwanPinyin,
  DictEntry,
} from './data/zhViDict';
import { supabase, isSupabaseConfigured } from './lib/supabase';

const CURRICULUM_DATA = loadCurriculum().map((v) => ({
  ...v,
  books: v.books.map((b) => (b.htmlPath ? b : { ...b, audioTracks: [] })),
}));
const COPYRIGHT_WATERMARK = 'Vui lòng đọc trên web không sao lưu. Cảm ơn.';

type NoteColor = 'amber' | 'sky' | 'emerald' | 'rose';

interface UserAccount {
  id: string;
  name: string;
  email: string;
  password?: string;
}

interface UserProgress {
  completedIds: string[];
  lastBookId: string | null;
  lastViewFormat: 'html' | 'pdf';
  pdfPages: Record<string, number>;
}

interface UserNote {
  id: string;
  bookId: string;
  bookTitle: string;
  volumeTitle: string;
  format: 'pdf' | 'html';
  page?: number;
  xPct?: number;
  yPct?: number;
  color: NoteColor;
  content: string;
  createdAt: string;
  updatedAt: string;
}

interface NoteDraft {
  id?: string;
  bookId: string;
  bookTitle: string;
  volumeTitle: string;
  format: 'pdf' | 'html';
  page?: number;
  xPct?: number;
  yPct?: number;
  color: NoteColor;
  content: string;
}

interface HighlightRect {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  heightPx?: number;
  page?: number;
}

interface LookupRequest {
  word: string;
  sentence: string;
  format: 'pdf' | 'html';
  page?: number;
  xPct?: number;
  yPct?: number;
  highlightRect?: HighlightRect;
}

interface PdfTextHit {
  id: string;
  str: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  lineContext: string;
  lineOffset: number;
}

const NOTE_COLOR_MAP: Record<NoteColor, { hex: string; label: string; dot: string; pin: string; badge: string; hl: string }> = {
  amber: { hex: '#D97706', label: 'Vàng', dot: 'bg-amber-500', pin: 'bg-amber-500 text-white border-amber-200', badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30', hl: 'bg-amber-300/45 border-b-2 border-amber-500/80 hover:bg-amber-300/65' },
  sky: { hex: '#0284C7', label: 'Xanh dương', dot: 'bg-sky-500', pin: 'bg-sky-600 text-white border-sky-200', badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30', hl: 'bg-sky-300/45 border-b-2 border-sky-500/80 hover:bg-sky-300/65' },
  emerald: { hex: '#059669', label: 'Xanh lá', dot: 'bg-emerald-500', pin: 'bg-emerald-600 text-white border-emerald-200', badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30', hl: 'bg-emerald-300/45 border-b-2 border-emerald-500/80 hover:bg-emerald-300/65' },
  rose: { hex: '#E11D48', label: 'Hồng', dot: 'bg-rose-500', pin: 'bg-rose-600 text-white border-rose-200', badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30', hl: 'bg-rose-300/45 border-b-2 border-rose-500/80 hover:bg-rose-300/65' },
};

const HL_META_RE = /\n?\[hl:([0-9.]+),([0-9.]+)(px)?\]\s*$/;

function parseHighlightNote(content: string): { cleanContent: string; wPct: number; hVal: number; hUnit: 'px' | '%' } | null {
  const m = content.match(HL_META_RE);
  if (!m) return null;
  const wPct = Number(m[1]);
  const hVal = Number(m[2]);
  const hUnit: 'px' | '%' = m[3] === 'px' ? 'px' : '%';
  if (!Number.isFinite(wPct) || !Number.isFinite(hVal) || wPct <= 0 || hVal <= 0) return null;
  return { cleanContent: content.replace(HL_META_RE, '').trim(), wPct, hVal, hUnit };
}

function stripHighlightMeta(content: string): string {
  return content.replace(HL_META_RE, '').trim();
}

const STORAGE_KEYS = {
  USERS: 'duongdai_users_v1',
  SESSION: 'duongdai_session_v1',
  PROGRESS_PREFIX: 'duongdai_progress_v2_',
  NOTES_PREFIX: 'duongdai_notes_v1_',
  THEME: 'duongdai_theme_v1',
  LOOKUP_AUTO_SPEAK: 'duongdai_lookup_auto_speak_v1',
};

function safeStorageGet<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeStorageSet(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch { }
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function injectHtmlBridge(rawHtml: string, sourceUrl: string, initialDarkMode = false): string {
  let baseHref = sourceUrl.replace(/[^/]*$/, '');
  try {
    baseHref = new URL('./', new URL(sourceUrl, window.location.href)).href;
  } catch { }
  const cleanedHtml = rawHtml
    .replace(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*>/gi, '')
    .replace(/<img\b(?![^>]*\bloading=)/gi, '<img loading="lazy" decoding="async"');
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(cleanedHtml);
  const viewportMeta = hasViewport
    ? ''
    : '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0" />';

  const bridgeHead = `
${viewportMeta}
<base href="${baseHref.replace(/"/g, '&quot;')}" />
<style id="duongdai-protect-css">
  :root {
    --dd-app-bg: ${initialDarkMode ? '#1A1918' : '#FAF8F4'};
    --dd-scroll-thumb: ${initialDarkMode ? 'rgba(168, 162, 152, 0.28)' : 'rgba(110, 104, 95, 0.30)'};
    --dd-scroll-thumb-hover: ${initialDarkMode ? 'rgba(168, 162, 152, 0.48)' : 'rgba(110, 104, 95, 0.50)'};
  }
  html.dd-dark {
    --dd-app-bg: #1A1918;
    --dd-scroll-thumb: rgba(168, 162, 152, 0.28);
    --dd-scroll-thumb-hover: rgba(168, 162, 152, 0.48);
    color-scheme: dark;
  }
  html.dd-light {
    --dd-app-bg: #FAF8F4;
    --dd-scroll-thumb: rgba(110, 104, 95, 0.30);
    --dd-scroll-thumb-hover: rgba(110, 104, 95, 0.50);
    color-scheme: light;
  }
  html, body {
    position: relative;
    -webkit-user-select: none !important;
    -moz-user-select: none !important;
    -ms-user-select: none !important;
    user-select: none !important;
    -webkit-touch-callout: none !important;
  }
  /* Hòa nền ngoài trang sách vào nền web, giữ nguyên 100% bố cục và nội dung bên trong từng trang sách (.pdf-page) */
  html.dd-has-pages,
  html.dd-has-pages body {
    background: var(--dd-app-bg) !important;
    background-color: var(--dd-app-bg) !important;
    margin: 0 !important;
    max-width: none !important;
    width: 100% !important;
    box-sizing: border-box !important;
  }
  html.dd-has-pages body {
    padding: 20px 16px 40px !important;
  }
  html.dd-has-pages .pdf-page,
  html.dd-has-pages section[data-page] {
    position: relative !important;
    margin-left: auto !important;
    margin-right: auto !important;
    content-visibility: auto;
    contain-intrinsic-size: auto 794px 1123px;
    contain: layout style;
  }
  .dd-page-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 25;
  }
  .dd-dogear {
    position: absolute;
    top: 0;
    right: 0;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    z-index: 35;
    pointer-events: auto;
    opacity: 0;
    transition: width 0.2s ease, height 0.2s ease, opacity 0.2s ease;
  }
  .dd-dogear::before {
    content: "";
    position: absolute;
    top: 0;
    right: 0;
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 0 22px 22px 0;
    border-color: transparent var(--dd-app-bg, #1A1918) transparent transparent;
    transition: border-width 0.2s ease;
  }
  .dd-dogear::after {
    content: "";
    position: absolute;
    top: 0;
    right: 0;
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 22px 0 0 22px;
    border-color: transparent transparent transparent #E7DFC8;
    box-shadow: -2px 2px 5px rgba(0, 0, 0, 0.14);
    transition: border-width 0.2s ease, border-color 0.2s ease;
  }
  .dd-dogear.is-folded {
    width: 48px;
    height: 48px;
    opacity: 1 !important;
  }
  .dd-dogear.is-folded::before {
    border-width: 0 44px 44px 0;
    border-color: transparent var(--dd-app-bg, #1A1918) transparent transparent;
  }
  .dd-dogear.is-folded::after {
    border-width: 44px 0 0 44px;
    border-color: transparent transparent transparent #F59E0B;
    box-shadow: -3px 4px 10px rgba(0, 0, 0, 0.26);
  }
  html.dd-dark.dd-has-pages .pdf-page,
  html.dd-dark.dd-has-pages section[data-page] {
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45) !important;
  }
  html:not(.dd-has-pages),
  html:not(.dd-has-pages) body {
    background: var(--dd-app-bg) !important;
    background-color: var(--dd-app-bg) !important;
  }
  html.dd-dark:not(.dd-has-pages) body {
    color: #E6E2DA;
  }
  ::-webkit-scrollbar {
    width: 10px;
    height: 10px;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    background: var(--dd-scroll-thumb);
    border-radius: 9999px;
    border: 2px solid transparent;
    background-clip: content-box;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: var(--dd-scroll-thumb-hover);
    background-clip: content-box;
  }
  body.dd-note-mode {
    cursor: crosshair !important;
  }
  img, svg, canvas {
    -webkit-user-drag: none !important;
  }
  #dd-note-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 9999;
  }
  .dd-note-pin {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 26px;
    height: 26px;
    border-radius: 9999px;
    border: 2px solid #ffffff;
    color: #ffffff;
    font-family: system-ui, sans-serif;
    font-size: 11px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 3px 10px rgba(0, 0, 0, 0.28);
    cursor: pointer;
    pointer-events: auto;
    transition: transform 0.15s ease;
  }
  .dd-note-pin:hover {
    transform: translate(-50%, -50%) scale(1.15);
  }
  .dd-hl-box {
    position: absolute;
    border-radius: 3px;
    cursor: pointer;
    pointer-events: auto;
    max-height: 48px;
    transition: opacity 0.15s ease;
  }
  .dd-hl-temp {
    position: absolute;
    border-radius: 3px;
    pointer-events: none;
    max-height: 64px;
  }
  @media print {
    body > * {
      display: none !important;
      visibility: hidden !important;
    }
    body::before {
      content: "${COPYRIGHT_WATERMARK}";
      display: flex;
      position: fixed;
      inset: 0;
      align-items: center;
      justify-content: center;
      font-family: system-ui, sans-serif;
      font-size: 24px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #6b7280;
      transform: rotate(-24deg);
      text-align: center;
    }
  }
</style>
<script id="duongdai-protect-js">
  (function () {
    var colorHex = { amber: '#D97706', sky: '#0284C7', emerald: '#059669', rose: '#E11D48' };
    var hlBg = {
      amber: 'rgba(252, 211, 77, 0.45)',
      sky: 'rgba(125, 211, 252, 0.45)',
      emerald: 'rgba(110, 231, 183, 0.45)',
      rose: 'rgba(253, 164, 175, 0.45)'
    };
    var hlBorder = {
      amber: 'rgba(217, 119, 6, 0.85)',
      sky: 'rgba(2, 132, 199, 0.85)',
      emerald: 'rgba(5, 150, 105, 0.85)',
      rose: 'rgba(225, 29, 72, 0.85)'
    };
    var CJK_RE = /[\\u3400-\\u9FFF\\uF900-\\uFAFF]/;
    var SENT_BREAK = /[。！？!?\\n；;]/;
    var HL_RE = /\\n?\\[hl:([0-9.]+),([0-9.]+)(px)?\\]\\s*$/;

    window.__ddNoteMode = false;
    window.__ddZoom = 1;

    function applyTheme(isDark) {
      var root = document.documentElement;
      if (!root) return;
      root.classList.toggle('dd-dark', Boolean(isDark));
      root.classList.toggle('dd-light', !isDark);
    }

    window.__ddBookmarkedPage = null;

    function renderDogEars(bookmarkedPage) {
      if (typeof bookmarkedPage !== 'undefined') {
        window.__ddBookmarkedPage = bookmarkedPage;
      }
      var pages = document.querySelectorAll('.pdf-page, section[data-page]');
      for (var i = 0; i < pages.length; i++) {
        var pageEl = pages[i];
        var pageNum = i + 1;
        var btn = pageEl.querySelector(':scope > .dd-dogear');
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'dd-dogear';
          btn.setAttribute('data-dd-page', String(pageNum));
          (function (pNum) {
            btn.addEventListener('click', function (ev) {
              ev.preventDefault();
              ev.stopPropagation();
              try {
                window.parent.postMessage({ type: 'DUONGDAI_HTML_TOGGLE_BOOKMARK', page: pNum }, '*');
              } catch (e) {}
            });
          })(pageNum);
          pageEl.appendChild(btn);
        }
        var isFolded = window.__ddBookmarkedPage === pageNum;
        btn.classList.toggle('is-folded', isFolded);
        btn.removeAttribute('title');
        btn.setAttribute('aria-label', isFolded ? ('Bỏ gấp trang ' + pageNum) : ('Gấp trang ' + pageNum));
      }
    }

    function detectCurrentVisiblePage() {
      var pages = document.querySelectorAll('.pdf-page, section[data-page]');
      if (!pages.length) return 1;
      var midY = window.innerHeight * 0.42;
      var bestPage = 1;
      var bestDist = Infinity;
      for (var i = 0; i < pages.length; i++) {
        var r = pages[i].getBoundingClientRect();
        if (r.top <= midY && r.bottom >= midY) return i + 1;
        var center = (r.top + r.bottom) / 2;
        var d = Math.abs(center - midY);
        if (d < bestDist) {
          bestDist = d;
          bestPage = i + 1;
        }
      }
      return bestPage;
    }

    function syncBookCanvas() {
      var firstPage = document.querySelector('.pdf-page, section[data-page]');
      if (firstPage && document.documentElement) {
        document.documentElement.classList.add('dd-has-pages');
        var p = firstPage.parentElement;
        while (p && p !== document.body && p !== document.documentElement) {
          p.style.setProperty('background', 'transparent', 'important');
          p.style.setProperty('background-color', 'transparent', 'important');
          p.style.setProperty('max-width', 'none', 'important');
          p = p.parentElement;
        }
        renderDogEars();
      }
    }

    var lastReportedPage = 0;
    var scrollReportTimer = null;
    function reportCurrentPageNow() {
      var curP = detectCurrentVisiblePage();
      if (curP && curP !== lastReportedPage) {
        lastReportedPage = curP;
        try {
          window.parent.postMessage({ type: 'DUONGDAI_HTML_PAGE_CHANGE', page: curP }, '*');
        } catch (err) {}
      }
    }
    window.addEventListener('scroll', function () {
      if (scrollReportTimer) window.clearTimeout(scrollReportTimer);
      scrollReportTimer = window.setTimeout(reportCurrentPageNow, 700);
    }, { passive: true });

    applyTheme(${initialDarkMode ? 'true' : 'false'});
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', syncBookCanvas, { once: true });
    } else {
      syncBookCanvas();
    }

    function notifyBlocked(reason) {
      try { window.parent.postMessage({ type: 'DUONGDAI_BLOCKED_ACTION', reason: reason || 'general' }, '*'); } catch (e) {}
    }

    function getPages() {
      return document.querySelectorAll('.pdf-page, section[data-page]');
    }

    function ensureLayer() {
      var layer = document.getElementById('dd-note-layer');
      if (!layer && document.body) {
        layer = document.createElement('div');
        layer.id = 'dd-note-layer';
        document.body.appendChild(layer);
      }
      return layer;
    }

    function ensurePageLayer(pageEl) {
      if (!pageEl) return ensureLayer();
      var pl = pageEl.querySelector(':scope > .dd-page-layer');
      if (!pl) {
        pl = document.createElement('div');
        pl.className = 'dd-page-layer';
        pageEl.appendChild(pl);
      }
      return pl;
    }

    function renderOverlay(notes, activeHl, activeColor) {
      var layer = ensureLayer();
      if (!layer) return;
      layer.innerHTML = '';
      var oldPageLayers = document.querySelectorAll('.dd-page-layer');
      for (var i = 0; i < oldPageLayers.length; i++) {
        oldPageLayers[i].innerHTML = '';
      }
      var pages = getPages();

      function resolveTargetLayer(pageNum) {
        if (typeof pageNum === 'number' && pageNum >= 1 && pages.length >= pageNum) {
          return ensurePageLayer(pages[pageNum - 1]);
        }
        return layer;
      }

      if (activeHl && typeof activeHl.leftPct === 'number') {
        var tmp = document.createElement('div');
        tmp.className = 'dd-hl-temp';
        tmp.style.left = activeHl.leftPct + '%';
        tmp.style.top = activeHl.topPct + '%';
        tmp.style.width = activeHl.widthPct + '%';
        tmp.style.height = (typeof activeHl.page === 'number' && activeHl.heightPct)
          ? (activeHl.heightPct + '%')
          : (activeHl.heightPx ? (activeHl.heightPx + 'px') : (activeHl.heightPct + '%'));
        tmp.style.background = hlBg[activeColor] || hlBg.amber;
        tmp.style.borderBottom = '2px solid ' + (hlBorder[activeColor] || hlBorder.amber);
        resolveTargetLayer(activeHl.page).appendChild(tmp);
      }

      if (!Array.isArray(notes)) return;
      notes.forEach(function (n, idx) {
        if (typeof n.xPct !== 'number' || typeof n.yPct !== 'number') return;
        var targetLayer = resolveTargetLayer(n.page);
        var m = (n.content || '').match(HL_RE);
        if (m) {
          var box = document.createElement('button');
          box.type = 'button';
          box.className = 'dd-hl-box';
          box.style.left = n.xPct + '%';
          box.style.top = n.yPct + '%';
          box.style.width = m[1] + '%';
          box.style.height = m[3] === 'px' ? (m[2] + 'px') : (m[2] + '%');
          box.style.background = hlBg[n.color] || hlBg.amber;
          box.style.borderBottom = '2px solid ' + (hlBorder[n.color] || hlBorder.amber);
          box.style.borderTop = '0';
          box.style.borderLeft = '0';
          box.style.borderRight = '0';
          box.title = (n.content || '').replace(HL_RE, '').trim().slice(0, 100);
          box.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            try { window.parent.postMessage({ type: 'DUONGDAI_HTML_OPEN_NOTE', noteId: n.id }, '*'); } catch (e) {}
          });
          targetLayer.appendChild(box);
          return;
        }
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dd-note-pin';
        btn.style.left = n.xPct + '%';
        btn.style.top = n.yPct + '%';
        btn.style.background = colorHex[n.color] || '#D97706';
        btn.textContent = String(idx + 1);
        btn.title = (n.content || '').slice(0, 80);
        btn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          try { window.parent.postMessage({ type: 'DUONGDAI_HTML_OPEN_NOTE', noteId: n.id }, '*'); } catch (e) {}
        });
        targetLayer.appendChild(btn);
      });
    }

    function extractWord(fullText, rawOffset) {
      if (!fullText || !CJK_RE.test(fullText)) return null;
      var offset = Math.max(0, Math.min(fullText.length - 1, rawOffset));
      var sStart = offset;
      while (sStart > 0 && !SENT_BREAK.test(fullText[sStart - 1])) sStart--;
      var sEnd = offset + 1;
      while (sEnd < fullText.length && !SENT_BREAK.test(fullText[sEnd])) sEnd++;
      var sentence = fullText.slice(sStart, sEnd).trim().slice(0, 180);
      var localOffset = Math.max(0, Math.min(sentence.length - 1, offset - sStart));
      var word = '';
      if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
        try {
          var seg = new Intl.Segmenter('zh-TW', { granularity: 'word' });
          var parts = seg.segment(sentence);
          for (var it = parts[Symbol.iterator](), step = it.next(); !step.done; step = it.next()) {
            var p = step.value;
            if (localOffset >= p.index && localOffset < p.index + p.segment.length) {
              if (CJK_RE.test(p.segment)) word = p.segment.trim();
              break;
            }
          }
        } catch (e) {}
      }
      if (!word) {
        var ch = sentence[localOffset];
        word = (ch && CJK_RE.test(ch)) ? ch : '';
      }
      return word ? { word: word, sentence: sentence } : null;
    }

    var zoomTimer = null;
    window.addEventListener('message', function (ev) {
      var d = ev.data || {};
      if (d.type === 'DUONGDAI_SYNC_NOTES') {
        window.__ddNoteMode = Boolean(d.noteMode);
        if (document.body) {
          document.body.classList.toggle('dd-note-mode', window.__ddNoteMode);
        }
        renderOverlay(d.notes || [], d.activeHighlight || null, d.activeHighlightColor || 'amber');
      } else if (d.type === 'DUONGDAI_SET_ZOOM' && typeof d.zoom === 'number') {
        var targetZ = d.zoom / 100;
        window.__ddZoom = targetZ;
        if (zoomTimer) clearTimeout(zoomTimer);
        zoomTimer = setTimeout(function () {
          if (document.documentElement) {
            document.documentElement.style.zoom = String(targetZ);
          }
        }, 60);
      } else if (d.type === 'DUONGDAI_SET_THEME' && typeof d.darkMode === 'boolean') {
        applyTheme(d.darkMode);
      } else if (d.type === 'DUONGDAI_SYNC_BOOKMARK') {
        renderDogEars(typeof d.page === 'number' ? d.page : null);
      } else if (d.type === 'DUONGDAI_TOGGLE_BOOKMARK_CURRENT') {
        var curP = detectCurrentVisiblePage();
        try {
          window.parent.postMessage({ type: 'DUONGDAI_HTML_TOGGLE_BOOKMARK', page: curP }, '*');
        } catch (e) {}
      } else if (d.type === 'DUONGDAI_SCROLL_TO_PCT') {
        var pages = getPages();
        if (typeof d.page === 'number' && d.page >= 1 && pages.length >= d.page) {
          var targetEl = pages[d.page - 1];
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(function () {
            try { targetEl.scrollIntoView({ behavior: 'auto', block: 'center' }); } catch (e) {}
          }, 160);
        } else if (typeof d.yPct === 'number') {
          var docH = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
          var targetY = Math.max(0, (d.yPct / 100) * docH - window.innerHeight * 0.35);
          window.scrollTo({ top: targetY, behavior: 'smooth' });
        }
      }
    });

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.classList && (t.classList.contains('dd-note-pin') || t.classList.contains('dd-hl-box') || t.classList.contains('dd-dogear'))) return;

      if (window.__ddNoteMode) {
        e.preventDefault();
        e.stopPropagation();
        var notePageEl = t && t.closest ? t.closest('.pdf-page, section[data-page]') : null;
        var notePageNum = notePageEl ? (Array.prototype.indexOf.call(getPages(), notePageEl) + 1) : undefined;
        var noteRefRect = (notePageEl || document.body).getBoundingClientRect();
        var xPct = noteRefRect.width > 0 ? Math.max(3, Math.min(97, ((e.clientX - noteRefRect.left) / noteRefRect.width) * 100)) : 50;
        var yPct = noteRefRect.height > 0 ? Math.max(1, Math.min(99, ((e.clientY - noteRefRect.top) / noteRefRect.height) * 100)) : 10;
        try {
          window.parent.postMessage({
            type: 'DUONGDAI_HTML_ADD_NOTE',
            page: notePageNum,
            xPct: Number(xPct.toFixed(2)),
            yPct: Number(yPct.toFixed(4))
          }, '*');
        } catch (err) {}
        return;
      }

      // Pinpoint tapped Chinese character via Range.getBoundingClientRect()
      if (!t || t.nodeType !== 1 || !CJK_RE.test(t.textContent || '')) return;
      var clickX = e.clientX;
      var clickY = e.clientY;
      var range = document.createRange();
      var walker = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
      var bestNode = null;
      var bestOffset = -1;
      var bestDist = Infinity;
      var cur;

      while ((cur = walker.nextNode())) {
        var txt = cur.textContent || '';
        if (!CJK_RE.test(txt)) continue;
        range.selectNodeContents(cur);
        var nr = range.getBoundingClientRect();
        if (clickX < nr.left - 12 || clickX > nr.right + 12 || clickY < nr.top - 12 || clickY > nr.bottom + 12) continue;
        for (var i = 0; i < txt.length; i++) {
          if (!CJK_RE.test(txt[i])) continue;
          range.setStart(cur, i);
          range.setEnd(cur, i + 1);
          var r = range.getBoundingClientRect();
          if (!r.width && !r.height) continue;
          if (clickX >= r.left - 4 && clickX <= r.right + 4 && clickY >= r.top - 4 && clickY <= r.bottom + 4) {
            bestNode = cur;
            bestOffset = i;
            bestDist = 0;
            break;
          }
          var dist = Math.hypot(clickX - (r.left + r.width / 2), clickY - (r.top + r.height / 2));
          if (dist < bestDist && dist < Math.max(24, r.height * 1.4)) {
            bestDist = dist;
            bestNode = cur;
            bestOffset = i;
          }
        }
        if (bestDist === 0) break;
      }

      if (!bestNode || bestOffset < 0) return;
      var blockEl = (bestNode.parentElement && bestNode.parentElement.closest('p, li, td, th, h1, h2, h3, h4, blockquote, div')) || bestNode.parentElement;
      var fullText = (blockEl && blockEl.textContent) || bestNode.textContent || '';
      var nodeText = bestNode.textContent || '';
      var idxInBlock = fullText.indexOf(nodeText);
      var totalOffset = idxInBlock >= 0 ? idxInBlock + bestOffset : bestOffset;
      var extracted = extractWord(fullText, totalOffset);
      if (!extracted) return;

      var hlRect = null;
      var hitPageEl = bestNode.parentElement && bestNode.parentElement.closest
        ? bestNode.parentElement.closest('.pdf-page, section[data-page]')
        : null;
      var hitPageNum = hitPageEl ? (Array.prototype.indexOf.call(getPages(), hitPageEl) + 1) : undefined;
      var refEl = hitPageEl || document.body;
      var refRect = refEl ? refEl.getBoundingClientRect() : null;
      try {
        var wLen = Math.max(1, extracted.word.length);
        var wStart = bestOffset;
        var foundIdx = nodeText.indexOf(extracted.word, Math.max(0, bestOffset - wLen + 1));
        if (foundIdx >= 0 && foundIdx <= bestOffset) wStart = foundIdx;
        var wEnd = Math.min(nodeText.length, wStart + wLen);
        range.setStart(bestNode, wStart);
        range.setEnd(bestNode, wEnd);
        var wr = range.getBoundingClientRect();
        var z = window.__ddZoom || 1;
        if (wr.width > 0 && wr.height > 0 && refRect && refRect.width > 0 && refRect.height > 0) {
          var relLeft = ((wr.left - refRect.left) / refRect.width) * 100;
          var relTop = ((wr.top - refRect.top) / refRect.height) * 100;
          var relWidth = (wr.width / refRect.width) * 100;
          var relHeight = (wr.height / refRect.height) * 100;
          var hUnscaled = Math.max(14, Math.min(48, Math.round(wr.height / z)));
          hlRect = {
            leftPct: Number(Math.max(0, Math.min(99, relLeft)).toFixed(3)),
            topPct: Number(Math.max(0, Math.min(99.9, relTop)).toFixed(4)),
            widthPct: Number(Math.max(0.6, Math.min(100, relWidth)).toFixed(3)),
            heightPct: Number(Math.max(0.2, Math.min(15, relHeight)).toFixed(4)),
            heightPx: hUnscaled,
            page: hitPageNum
          };
        }
      } catch (err) {}

      try {
        var fallbackX = refRect && refRect.width > 0 ? Number((((e.clientX - refRect.left) / refRect.width) * 100).toFixed(3)) : 50;
        var fallbackY = refRect && refRect.height > 0 ? Number((((e.clientY - refRect.top) / refRect.height) * 100).toFixed(4)) : 10;
        window.parent.postMessage({
          type: 'DUONGDAI_HTML_LOOKUP',
          word: extracted.word,
          sentence: extracted.sentence,
          page: hitPageNum,
          xPct: hlRect ? hlRect.leftPct : fallbackX,
          yPct: hlRect ? hlRect.topPct : fallbackY,
          highlightRect: hlRect
        }, '*');
      } catch (err) {}
    }, true);

    window.print = function () { notifyBlocked('print'); };
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); notifyBlocked('general'); }, true);
    document.addEventListener('copy', function (e) { e.preventDefault(); notifyBlocked('general'); }, true);
    document.addEventListener('cut', function (e) { e.preventDefault(); notifyBlocked('general'); }, true);
    document.addEventListener('dragstart', function (e) { e.preventDefault(); }, true);
    window.addEventListener('beforeprint', function (e) { e.preventDefault(); notifyBlocked('print'); }, true);
    document.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase();
      var ctrl = e.ctrlKey || e.metaKey;
      if (
        (ctrl && (k === 'p' || k === 's' || k === 'u' || k === 'c')) ||
        k === 'f12' ||
        (ctrl && e.shiftKey && (k === 'i' || k === 'j' || k === 'c'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        notifyBlocked(k === 'p' ? 'print' : 'general');
      }
    }, true);
  })();
</script>`;

  if (/<head[^>]*>/i.test(cleanedHtml)) {
    return cleanedHtml.replace(/<head([^>]*)>/i, `<head$1>${bridgeHead}`);
  }
  if (/<html[^>]*>/i.test(cleanedHtml)) {
    return cleanedHtml.replace(/<html([^>]*)>/i, `<html$1><head>${bridgeHead}</head>`);
  }
  return `<!doctype html><html><head>${bridgeHead}</head><body>${cleanedHtml}</body></html>`;
}

let pdfJsLoadPromise: Promise<any> | null = null;
function loadPdfJs(): Promise<any> {
  if (typeof window !== 'undefined' && (window as any).pdfjsLib) {
    return Promise.resolve((window as any).pdfjsLib);
  }
  if (!pdfJsLoadPromise) {
    pdfJsLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.async = true;
      script.onload = () => {
        const lib = (window as any).pdfjsLib;
        if (!lib) return reject(new Error('Không khởi tạo được PDF.js.'));
        lib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(lib);
      };
      script.onerror = () => reject(new Error('Không tải được thư viện PDF.js.'));
      document.head.appendChild(script);
    });
  }
  return pdfJsLoadPromise;
}

const LazyPdfPage = React.memo(function LazyPdfPage({
  pdfDoc,
  pageNumber,
  renderScale,
  estWidth,
  estHeight,
  isCompact,
  darkMode,
  pageNotes,
  noteMode,
  onAddNoteAt,
  onOpenNote,
  onLookupWord,
  activeHighlight,
  activeHighlightColor,
  isBookmarked,
  onToggleBookmark,
  onVisible,
  onBlocked,
}: {
  pdfDoc: any;
  pageNumber: number;
  renderScale: number;
  estWidth: number;
  estHeight: number;
  isCompact: boolean;
  darkMode: boolean;
  pageNotes: UserNote[];
  noteMode: boolean;
  onAddNoteAt: (page: number, xPct: number, yPct: number) => void;
  onOpenNote: (note: UserNote) => void;
  onLookupWord: (req: LookupRequest) => void;
  activeHighlight: HighlightRect | null;
  activeHighlightColor: NoteColor;
  isBookmarked?: boolean;
  onToggleBookmark?: (page: number) => void;
  onVisible: (p: number) => void;
  onBlocked: (reason?: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2);
  const [textHits, setTextHits] = useState<PdfTextHit[]>([]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const renderObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setShouldRender(entry.isIntersecting);
        }
      },
      { rootMargin: isCompact ? '400px 0px' : '850px 0px' }
    );
    renderObs.observe(el);

    const activeObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            onVisible(pageNumber);
          }
        }
      },
      { rootMargin: '-35% 0px -55% 0px' }
    );
    activeObs.observe(el);

    return () => {
      renderObs.disconnect();
      activeObs.disconnect();
    };
  }, [pageNumber, onVisible, isCompact]);

  useEffect(() => {
    if (!shouldRender) {
      if (canvasRef.current) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
      }
      setTextHits([]);
      return;
    }
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: any = null;
    const timer = window.setTimeout(() => {
      if (cancelled || !canvasRef.current) return;
      pdfDoc
        .getPage(pageNumber)
        .then((pdfPageObj: any) => {
          if (cancelled || !canvasRef.current) return;
          const maxDpr = isCompact ? 1.5 : 2;
          const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
          const viewport = pdfPageObj.getViewport({ scale: renderScale * dpr });
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
          canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
          renderTask = pdfPageObj.render({ canvasContext: ctx, viewport });
          return renderTask.promise.then(() => pdfPageObj.getTextContent()).then((tc: any) => {
            if (cancelled || !tc?.items) return;
            const cssVp = pdfPageObj.getViewport({ scale: renderScale });
            const rawItems: Array<{ str: string; vx: number; vy: number; wPx: number; hPx: number }> = [];
            for (const item of tc.items) {
              const str = String(item?.str || '');
              if (!str.trim() || !hasChineseChar(str)) continue;
              const tr = item.transform || [1, 0, 0, 1, 0, 0];
              const fontH = Math.hypot(tr[2], tr[3]) || Math.abs(tr[0]) || 12;
              const [vx, vy] = cssVp.convertToViewportPoint(tr[4], tr[5]);
              const hPx = Math.max(10, fontH * renderScale);
              const wPx = Math.max(hPx, (item.width || str.length * fontH) * renderScale);
              rawItems.push({ str, vx, vy, wPx, hPx });
            }
            const hits: PdfTextHit[] = rawItems.map((it, idx) => {
              const sameLine = rawItems
                .filter((o) => Math.abs(o.vy - it.vy) <= it.hPx * 0.75)
                .sort((a, b) => a.vx - b.vx);
              let lineContext = '';
              let lineOffset = 0;
              for (const seg of sameLine) {
                if (seg === it) lineOffset = lineContext.length;
                lineContext += seg.str;
              }
              return {
                id: `${pageNumber}-${idx}`,
                str: it.str,
                leftPct: Math.max(0, Math.min(98, (it.vx / cssVp.width) * 100)),
                topPct: Math.max(0, Math.min(98, ((it.vy - it.hPx * 0.88) / cssVp.height) * 100)),
                widthPct: Math.max(1, Math.min(100, (it.wPx / cssVp.width) * 100)),
                heightPct: Math.max(1, Math.min(18, ((it.hPx * 1.15) / cssVp.height) * 100)),
                lineContext: lineContext || it.str,
                lineOffset,
              };
            });
            setTextHits(hits);
          });
        })
        .catch(() => { });
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (renderTask?.cancel) {
        try { renderTask.cancel(); } catch { }
      }
    };
  }, [shouldRender, pdfDoc, pageNumber, renderScale, isCompact]);

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!noteMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(3, Math.min(97, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(3, Math.min(97, ((e.clientY - rect.top) / rect.height) * 100));
    onAddNoteAt(pageNumber, Number(xPct.toFixed(2)), Number(yPct.toFixed(2)));
  };

  return (
    <div
      ref={containerRef}
      id={`pdf-page-${pageNumber}`}
      style={{ minHeight: `${estHeight}px`, minWidth: `${estWidth}px` }}
      className={`flex flex-col items-center justify-center relative ${noteMode ? 'cursor-crosshair' : ''}`}
      onClick={handlePageClick}
      onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
      onDragStart={(e) => e.preventDefault()}
    >
      {shouldRender ? (
        <div className="relative inline-block">
          <canvas
            ref={canvasRef}
            onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
            onDragStart={(e) => e.preventDefault()}
            className="shadow-md rounded bg-white max-w-none block select-none"
          />
          {onToggleBookmark && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleBookmark(pageNumber);
              }}
              aria-label={isBookmarked ? `Bỏ gấp trang ${pageNumber}` : `Gấp trang ${pageNumber}`}
              className={`absolute top-0 right-0 z-20 p-0 border-0 bg-transparent cursor-pointer transition-all touch-manipulation ${isBookmarked ? 'w-12 h-12 opacity-100' : 'w-9 h-9 opacity-0'
                }`}
            >
              <span
                style={{
                  borderWidth: isBookmarked ? '0 44px 44px 0' : '0 22px 22px 0',
                  borderColor: `transparent ${darkMode ? '#262522' : '#F0ECE2'} transparent transparent`,
                }}
                className="absolute top-0 right-0 w-0 h-0 border-solid transition-all"
              />
              <span
                style={{
                  borderWidth: isBookmarked ? '44px 0 0 44px' : '22px 0 0 22px',
                  borderColor: `transparent transparent transparent ${isBookmarked ? '#F59E0B' : '#E7DFC8'}`,
                  boxShadow: isBookmarked ? '-3px 4px 10px rgba(0,0,0,0.26)' : '-2px 2px 5px rgba(0,0,0,0.14)',
                }}
                className="absolute top-0 right-0 w-0 h-0 border-solid transition-all"
              />
            </button>
          )}
          {!noteMode && textHits.length > 0 && (
            <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
              {textHits.map((hit) => (
                <span
                  key={hit.id}
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const spanRect = e.currentTarget.getBoundingClientRect();
                    const ratio = spanRect.width > 0 ? Math.max(0, Math.min(0.99, (e.clientX - spanRect.left) / spanRect.width)) : 0;
                    const charInSpan = Math.floor(ratio * hit.str.length);
                    const extracted = extractWordAndSentence(hit.lineContext, hit.lineOffset + charInSpan);
                    if (extracted) {
                      const wordIdxInSpan = hit.str.indexOf(extracted.word);
                      const startIdx = wordIdxInSpan >= 0 ? wordIdxInSpan : Math.max(0, Math.min(hit.str.length - 1, charInSpan));
                      const charW = hit.widthPct / Math.max(1, hit.str.length);
                      const hlLeft = Number((hit.leftPct + startIdx * charW).toFixed(2));
                      const hlWidth = Number(Math.max(1.2, Math.min(hit.widthPct - startIdx * charW, extracted.word.length * charW)).toFixed(2));
                      const hlTop = Number(hit.topPct.toFixed(2));
                      const hlHeight = Number(hit.heightPct.toFixed(2));
                      onLookupWord({
                        word: extracted.word,
                        sentence: extracted.sentence,
                        format: 'pdf',
                        page: pageNumber,
                        xPct: hlLeft,
                        yPct: hlTop,
                        highlightRect: { leftPct: hlLeft, topPct: hlTop, widthPct: hlWidth, heightPct: hlHeight },
                      });
                    }
                  }}
                  style={{
                    left: `${hit.leftPct}%`,
                    top: `${hit.topPct}%`,
                    width: `${hit.widthPct}%`,
                    height: `${hit.heightPct}%`,
                  }}
                  title="Chạm để tra nghĩa từ"
                  className="absolute pointer-events-auto cursor-pointer hover:bg-amber-400/25 active:bg-amber-400/40 rounded-[2px] transition-colors"
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          style={{ width: `${estWidth}px`, height: `${estHeight}px` }}
          className={`rounded shadow-sm flex items-center justify-center text-xs opacity-50 ${darkMode ? 'bg-[#2C2B28]' : 'bg-white'
            }`}
        >
          Trang {pageNumber}
        </div>
      )}

      {/* Vệt highlight tạm thời khi đang tra từ trên trang PDF */}
      {shouldRender && activeHighlight && (
        <div
          style={{
            left: `${activeHighlight.leftPct}%`,
            top: `${activeHighlight.topPct}%`,
            width: `${activeHighlight.widthPct}%`,
            height: `${activeHighlight.heightPct}%`,
          }}
          className={`absolute z-[9] rounded-[3px] pointer-events-none transition-all ${NOTE_COLOR_MAP[activeHighlightColor]?.hl || NOTE_COLOR_MAP.amber.hl}`}
        />
      )}

      {/* Ghim ghi chú & vệt highlight đã lưu trực tiếp trên trang PDF */}
      {pageNotes.map((note, idx) => {
        const hl = parseHighlightNote(note.content);
        if (hl) {
          return (
            <button
              key={note.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenNote(note);
              }}
              style={{
                left: `${note.xPct ?? 10}%`,
                top: `${note.yPct ?? 10}%`,
                width: `${hl.wPct}%`,
                height: `${hl.hVal}${hl.hUnit}`,
              }}
              title={hl.cleanContent}
              className={`absolute z-10 rounded-[3px] cursor-pointer transition touch-manipulation ${NOTE_COLOR_MAP[note.color]?.hl || NOTE_COLOR_MAP.amber.hl}`}
            />
          );
        }
        return (
          <button
            key={note.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenNote(note);
            }}
            style={{
              left: `${note.xPct ?? 88}%`,
              top: `${note.yPct ?? 12}%`,
              transform: 'translate(-50%, -50%)',
            }}
            title={note.content}
            className={`absolute z-10 w-7 h-7 rounded-full border-2 shadow-md flex items-center justify-center text-[11px] font-bold hover:scale-110 transition touch-manipulation ${NOTE_COLOR_MAP[note.color]?.pin || NOTE_COLOR_MAP.amber.pin}`}
          >
            {idx + 1}
          </button>
        );
      })}
    </div>
  );
});

function StaticPdfViewer({
  pdfPath,
  zoom,
  onNumPages,
  onPageChange,
  jumpToPage,
  jumpSignal,
  darkMode,
  bookNotes,
  noteMode,
  onAddNoteAt,
  onOpenNote,
  onLookupWord,
  activeLookupPage,
  activeHighlight,
  activeHighlightColor,
  bookmarkedPage,
  onToggleBookmark,
  onBlocked,
}: {
  pdfPath: string;
  zoom: number;
  onNumPages: (n: number) => void;
  onPageChange: (p: number) => void;
  jumpToPage: number;
  jumpSignal: number;
  darkMode: boolean;
  bookNotes: UserNote[];
  noteMode: boolean;
  onAddNoteAt: (page: number, xPct: number, yPct: number) => void;
  onOpenNote: (note: UserNote) => void;
  onLookupWord: (req: LookupRequest) => void;
  activeLookupPage?: number;
  activeHighlight: HighlightRect | null;
  activeHighlightColor: NoteColor;
  bookmarkedPage?: number | null;
  onToggleBookmark?: (page: number) => void;
  onBlocked: (reason?: string) => void;
}) {
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(
    typeof window !== 'undefined' ? Math.min(window.innerWidth - 32, 820) : 680
  );
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState(0);
  const [naturalDims, setNaturalDims] = useState({ width: 595, height: 842 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const el = viewerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 120) setContainerWidth(w);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    setPdfDoc(null);
    setNumPages(0);

    fetch(pdfPath)
      .then((res) => {
        if (!res.ok) throw new Error('Không thể tải tài liệu. Vui lòng kiểm tra lại kết nối.');
        return res.arrayBuffer();
      })
      .then((buf) => loadPdfJs().then((lib) => lib.getDocument({ data: buf }).promise))
      .then(async (doc: any) => {
        if (cancelled) return;
        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        if (cancelled) return;
        setNaturalDims({ width: Math.floor(vp.width), height: Math.floor(vp.height) });
        setPdfDoc(doc);
        setNumPages(doc.numPages || 1);
        onNumPages(doc.numPages || 1);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setErrorMsg(err.message || 'Không thể mở tài liệu.');
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [pdfPath]);

  useEffect(() => {
    if (jumpSignal === 0) return;
    const el = document.getElementById(`pdf-page-${jumpToPage}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [jumpToPage, jumpSignal]);

  if (errorMsg) {
    return (
      <div className={`p-6 sm:p-8 rounded-xl border text-center text-sm space-y-2 ${darkMode ? 'bg-[#252422] border-[#353330]' : 'bg-white border-[#E6DFD3]'}`}>
        <p className="font-medium text-amber-600 dark:text-amber-400">{errorMsg}</p>
      </div>
    );
  }

  const isCompact = containerWidth < 680;
  const horizontalPad = isCompact ? 16 : 48;
  const fitScale = Math.min(1.25, Math.max(0.45, (containerWidth - horizontalPad) / Math.max(200, naturalDims.width)));
  const renderScale = fitScale * (zoom / 100);
  const scaledW = Math.floor(naturalDims.width * renderScale);
  const scaledH = Math.floor(naturalDims.height * renderScale);

  return (
    <div
      ref={viewerRef}
      className={`relative protected-content ios-scroll rounded-xl border p-2 sm:p-6 overflow-x-auto flex flex-col items-center gap-3 sm:gap-5 min-h-[60dvh] ${darkMode ? 'bg-[#262522] border-[#3C3A36]' : 'bg-[#F0ECE2] border-[#DFD7C8]'}`}
      onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
    >
      {loading && <div className="py-12 text-xs opacity-75">Đang tải tài liệu...</div>}
      {!loading && pdfDoc && Array.from({ length: numPages }, (_, idx) => {
        const pNum = idx + 1;
        const pNotes = bookNotes.filter((n) => (n.page || 1) === pNum);
        return (
          <LazyPdfPage
            key={`${pdfPath}-${pNum}`}
            pdfDoc={pdfDoc}
            pageNumber={pNum}
            renderScale={renderScale}
            estWidth={scaledW}
            estHeight={scaledH}
            isCompact={isCompact}
            darkMode={darkMode}
            pageNotes={pNotes}
            noteMode={noteMode}
            onAddNoteAt={onAddNoteAt}
            onOpenNote={onOpenNote}
            onLookupWord={onLookupWord}
            activeHighlight={activeLookupPage === pNum ? activeHighlight : null}
            activeHighlightColor={activeHighlightColor}
            isBookmarked={bookmarkedPage === pNum}
            onToggleBookmark={onToggleBookmark}
            onVisible={onPageChange}
            onBlocked={onBlocked}
          />
        );
      })}
    </div>
  );
}

const HTML_BLOB_CACHE = new Map<string, string>();
const HTML_BLOB_CACHE_MAX = 2;

const HTML_CACHE_STORAGE_NAME = 'duongdai-html-cache-v1';

async function fetchHtmlWithCache(htmlPath: string): Promise<string> {
  const canUseCache = typeof window !== 'undefined' && 'caches' in window;
  if (canUseCache) {
    try {
      const cache = await window.caches.open(HTML_CACHE_STORAGE_NAME);
      const cachedResp = await cache.match(htmlPath);
      if (cachedResp) {
        const cachedText = await cachedResp.text();
        const cachedEtag = cachedResp.headers.get('etag');
        const cachedMod = cachedResp.headers.get('last-modified');
        const cachedLen = cachedResp.headers.get('content-length');
        fetch(htmlPath, { method: 'HEAD', cache: 'no-cache' })
          .then(async (headRes) => {
            if (!headRes.ok) return;
            const newEtag = headRes.headers.get('etag');
            const newMod = headRes.headers.get('last-modified');
            const newLen = headRes.headers.get('content-length');
            const changed =
              (newEtag && cachedEtag && newEtag !== cachedEtag) ||
              (newMod && cachedMod && newMod !== cachedMod) ||
              (newLen && cachedLen && newLen !== cachedLen);
            if (changed) {
              const freshRes = await fetch(htmlPath, { cache: 'no-cache' });
              if (freshRes.ok) {
                await cache.put(htmlPath, freshRes.clone());
                HTML_BLOB_CACHE.delete(htmlPath);
              }
            }
          })
          .catch(() => { });
        return cachedText;
      }
    } catch { }
  }

  const res = await fetch(htmlPath);
  if (!res.ok) {
    throw new Error('Không thể tải tài liệu. Vui lòng kiểm tra lại kết nối.');
  }
  if (canUseCache) {
    try {
      const cache = await window.caches.open(HTML_CACHE_STORAGE_NAME);
      await cache.put(htmlPath, res.clone());
    } catch { }
  }
  return res.text();
}

function getOrCreateHtmlBlobUrl(cacheKey: string, htmlContent: string): string {
  const existing = HTML_BLOB_CACHE.get(cacheKey);
  if (existing) {
    HTML_BLOB_CACHE.delete(cacheKey);
    HTML_BLOB_CACHE.set(cacheKey, existing);
    return existing;
  }
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  HTML_BLOB_CACHE.set(cacheKey, url);
  while (HTML_BLOB_CACHE.size > HTML_BLOB_CACHE_MAX) {
    const oldestKey = HTML_BLOB_CACHE.keys().next().value;
    if (!oldestKey) break;
    const oldestUrl = HTML_BLOB_CACHE.get(oldestKey);
    if (oldestUrl) {
      try { URL.revokeObjectURL(oldestUrl); } catch { }
    }
    HTML_BLOB_CACHE.delete(oldestKey);
  }
  return url;
}

const ProtectedHtmlViewer = React.memo(function ProtectedHtmlViewer({
  htmlPath,
  title,
  iframeRef,
  onLoad,
  zoom,
  darkMode,
  htmlNotes,
  noteMode,
  scrollTargetPage,
  scrollTargetPct,
  scrollSignal,
  activeHighlight,
  activeHighlightColor,
  bookmarkedPage,
  onBlocked,
}: {
  htmlPath: string;
  title: string;
  iframeRef: React.RefObject<HTMLIFrameElement>;
  onLoad: () => void;
  zoom: number;
  darkMode: boolean;
  htmlNotes: UserNote[];
  noteMode: boolean;
  scrollTargetPage: number | null;
  scrollTargetPct: number | null;
  scrollSignal: number;
  activeHighlight: HighlightRect | null;
  activeHighlightColor: NoteColor;
  bookmarkedPage: number | null;
  onBlocked: (reason?: string) => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const darkModeRef = useRef(darkMode);
  darkModeRef.current = darkMode;

  useEffect(() => {
    let cancelled = false;
    setErrorMsg('');

    const cached = HTML_BLOB_CACHE.get(htmlPath);
    if (cached) {
      HTML_BLOB_CACHE.delete(htmlPath);
      HTML_BLOB_CACHE.set(htmlPath, cached);
      setBlobUrl(cached);
      setLoading(false);
      return;
    }

    setLoading(true);
    setBlobUrl('');

    fetchHtmlWithCache(htmlPath)
      .then((html) => {
        if (cancelled) return;
        const injected = injectHtmlBridge(html, htmlPath, darkModeRef.current);
        const url = getOrCreateHtmlBlobUrl(htmlPath, injected);
        setBlobUrl(url);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setErrorMsg(err.message || 'Không thể mở tài liệu.');
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [htmlPath]);

  const syncOverlayToIframe = useCallback(() => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        {
          type: 'DUONGDAI_SYNC_NOTES',
          noteMode,
          activeHighlight,
          activeHighlightColor,
          notes: htmlNotes.map((n) => ({
            id: n.id,
            page: n.page,
            xPct: n.xPct,
            yPct: n.yPct,
            color: n.color,
            content: n.content,
          })),
        },
        '*'
      );
    } catch { }
  }, [iframeRef, htmlNotes, noteMode, activeHighlight, activeHighlightColor]);

  useEffect(() => {
    if (!loading) syncOverlayToIframe();
  }, [loading, syncOverlayToIframe]);

  useEffect(() => {
    if (loading) return;
    try {
      iframeRef.current?.contentWindow?.postMessage({ type: 'DUONGDAI_SET_ZOOM', zoom }, '*');
    } catch { }
  }, [zoom, loading, iframeRef]);

  useEffect(() => {
    if (loading) return;
    try {
      iframeRef.current?.contentWindow?.postMessage({ type: 'DUONGDAI_SET_THEME', darkMode }, '*');
    } catch { }
  }, [darkMode, loading, iframeRef]);

  useEffect(() => {
    if (loading) return;
    try {
      iframeRef.current?.contentWindow?.postMessage({ type: 'DUONGDAI_SYNC_BOOKMARK', page: bookmarkedPage }, '*');
    } catch { }
  }, [bookmarkedPage, loading, iframeRef]);

  useEffect(() => {
    if (scrollSignal === 0 || (scrollTargetPct === null && scrollTargetPage === null) || loading) return;
    const t = window.setTimeout(() => {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'DUONGDAI_SCROLL_TO_PCT', page: scrollTargetPage ?? undefined, yPct: scrollTargetPct ?? undefined },
          '*'
        );
      } catch { }
    }, 180);
    return () => window.clearTimeout(t);
  }, [scrollTargetPage, scrollTargetPct, scrollSignal, loading, iframeRef]);

  if (errorMsg) {
    return (
      <div className={`flex-1 w-full flex items-center justify-center p-6 sm:p-8 text-center text-sm ${darkMode ? 'bg-[#1A1918]' : 'bg-[#FAF8F4]'}`}>
        <div className={`max-w-md p-6 rounded-xl border space-y-2 ${darkMode ? 'bg-[#252422] border-[#353330]' : 'bg-white border-[#E6DFD3]'}`}>
          <p className="font-medium text-amber-600 dark:text-amber-400">{errorMsg}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative flex-1 w-full h-full min-h-0 protected-content overflow-hidden ${darkMode ? 'bg-[#1A1918]' : 'bg-[#FAF8F4]'}`}
      onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
    >
      {loading ? (
        <div className={`w-full h-full flex items-center justify-center text-xs ${darkMode ? 'bg-[#1A1918] text-[#A8A298]' : 'bg-[#FAF8F4] text-[#6E685F]'}`}>
          Đang tải tài liệu...
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          onLoad={() => {
            onLoad();
            syncOverlayToIframe();
            try {
              iframeRef.current?.contentWindow?.postMessage({ type: 'DUONGDAI_SET_ZOOM', zoom }, '*');
              iframeRef.current?.contentWindow?.postMessage({ type: 'DUONGDAI_SET_THEME', darkMode }, '*');
              iframeRef.current?.contentWindow?.postMessage({ type: 'DUONGDAI_SYNC_BOOKMARK', page: bookmarkedPage }, '*');
              if (scrollTargetPage !== null || scrollTargetPct !== null) {
                window.setTimeout(() => {
                  try {
                    iframeRef.current?.contentWindow?.postMessage(
                      { type: 'DUONGDAI_SCROLL_TO_PCT', page: scrollTargetPage ?? undefined, yPct: scrollTargetPct ?? undefined },
                      '*'
                    );
                  } catch { }
                }, 120);
              }
            } catch { }
          }}
          title={title}
          src={blobUrl}
          sandbox="allow-scripts allow-same-origin"
          className="w-full h-full block border-0 bg-transparent"
        />
      )}
    </div>
  );
});

const AudioPlayerBar = React.memo(function AudioPlayerBar({
  bookId,
  tracks,
  theme,
  onBlocked,
}: {
  bookId: string;
  tracks: AudioTrack[];
  theme: { bgSurface: string; bgInput: string; accentBg: string; accentText: string; accentSoft: string };
  onBlocked: (reason?: string) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [selectedAudioGroup, setSelectedAudioGroup] = useState('ALL');
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [playerMinimized, setPlayerMinimized] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [audioError, setAudioError] = useState('');

  useEffect(() => {
    setSelectedAudioGroup('ALL');
    setTrackIndex(0);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError('');
  }, [bookId]);

  const audioGroups = useMemo(() => {
    const groups: string[] = [];
    for (const t of tracks) {
      if (t.group && !groups.includes(t.group)) groups.push(t.group);
    }
    return groups;
  }, [tracks]);

  const visibleTracks = useMemo(() => {
    return selectedAudioGroup === 'ALL' ? tracks : tracks.filter((t) => t.group === selectedAudioGroup);
  }, [tracks, selectedAudioGroup]);

  const currentTrack = visibleTracks[trackIndex] || visibleTracks[0] || null;

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.loop = isLooping;
    }
  }, [playbackRate, isLooping, currentTrack?.audioPath]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().then(() => setIsPlaying(true)).catch(() => setAudioError('Không thể phát tệp âm thanh này.'));
    }
  };

  const seekBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = Math.max(0, Math.min(audio.duration || 0, audio.currentTime + delta));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  if (!currentTrack) return null;

  return (
    <footer className={`shrink-0 safe-bottom border-t shadow-lg z-20 ${theme.bgSurface}`}>
      <audio
        ref={audioRef}
        src={currentTrack.audioPath}
        playsInline
        preload="metadata"
        controlsList="nodownload noplaybackrate"
        onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
        onLoadedMetadata={(e) => { setDuration(e.currentTarget.duration || 0); setAudioError(''); }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onError={() => setAudioError('Không thể tải tệp âm thanh này.')}
        onEnded={() => { if (!isLooping) setIsPlaying(false); }}
      />
      {playerMinimized ? (
        <div className="px-3 sm:px-4 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <button type="button" onClick={togglePlay} className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 touch-manipulation ${theme.accentBg}`}>
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
            <span className="truncate font-medium">
              {currentTrack.group ? `${currentTrack.group} · ${currentTrack.title}` : currentTrack.title}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[11px] opacity-70">{formatTime(currentTime)}</span>
            <button type="button" onClick={() => setPlayerMinimized(false)} className="p-1.5 rounded-lg border touch-manipulation" aria-label="Mở rộng trình phát">
              <ChevronUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap sm:flex-nowrap">
              <Volume2 className={`w-4 h-4 shrink-0 hidden sm:block ${theme.accentText}`} />
              {audioGroups.length > 0 && (
                <select
                  value={selectedAudioGroup}
                  onChange={(e) => { setSelectedAudioGroup(e.target.value); setTrackIndex(0); setIsPlaying(false); setAudioError(''); }}
                  className={`rounded border px-2 py-1 text-xs max-w-[125px] sm:max-w-[150px] ${theme.bgInput}`}
                >
                  <option value="ALL">Tất cả ({tracks.length})</option>
                  {audioGroups.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              )}
              <div className="flex items-center gap-1 min-w-0 flex-1">
                <button type="button" disabled={trackIndex <= 0} onClick={() => { setTrackIndex((i) => Math.max(0, i - 1)); setIsPlaying(false); setAudioError(''); }} className="p-1.5 sm:p-1 border rounded disabled:opacity-30 shrink-0 touch-manipulation"><SkipBack className="w-3.5 h-3.5" /></button>
                <select
                  value={trackIndex}
                  onChange={(e) => { setTrackIndex(Number(e.target.value)); setIsPlaying(false); setAudioError(''); }}
                  className={`rounded border px-2 py-1 text-xs min-w-0 flex-1 sm:max-w-[220px] truncate ${theme.bgInput}`}
                >
                  {visibleTracks.map((t, idx) => <option key={t.id} value={idx}>{t.group && selectedAudioGroup === 'ALL' ? `${t.group} · ${t.title}` : t.title}</option>)}
                </select>
                <button type="button" disabled={trackIndex >= visibleTracks.length - 1} onClick={() => { setTrackIndex((i) => Math.min(visibleTracks.length - 1, i + 1)); setIsPlaying(false); setAudioError(''); }} className="p-1.5 sm:p-1 border rounded disabled:opacity-30 shrink-0 touch-manipulation"><SkipForward className="w-3.5 h-3.5" /></button>
              </div>
            </div>
            <button type="button" onClick={() => setPlayerMinimized(true)} className="p-1.5 rounded-lg border shrink-0 touch-manipulation" aria-label="Thu gọn trình phát"><ChevronDown className="w-4 h-4" /></button>
          </div>
          {audioError && <p className="text-[11px] text-amber-600">{audioError}</p>}
          <div className="flex items-center gap-2 text-[11px] font-mono">
            <span className="w-10 text-right">{formatTime(currentTime)}</span>
            <input type="range" min={0} max={duration || 1} step={0.1} value={currentTime} onChange={(e) => { if (audioRef.current) audioRef.current.currentTime = Number(e.target.value); setCurrentTime(Number(e.target.value)); }} className="flex-1 accent-[#2B5B84] h-2 touch-manipulation" />
            <span className="w-10">{formatTime(duration)}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => seekBy(-10)} className="px-2 py-1.5 sm:py-1 border rounded text-[11px] touch-manipulation">-10s</button>
              <button type="button" onClick={() => seekBy(-5)} className="px-2 py-1.5 sm:py-1 border rounded text-[11px] inline-flex items-center gap-0.5 touch-manipulation"><RotateCcw className="w-3 h-3" />5s</button>
              <button type="button" onClick={togglePlay} className={`w-9 h-9 rounded-full flex items-center justify-center mx-1 touch-manipulation ${theme.accentBg}`}>{isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}</button>
              <button type="button" onClick={() => seekBy(5)} className="px-2 py-1.5 sm:py-1 border rounded text-[11px] inline-flex items-center gap-0.5 touch-manipulation">5s<RotateCw className="w-3 h-3" /></button>
              <button type="button" onClick={() => seekBy(10)} className="px-2 py-1.5 sm:py-1 border rounded text-[11px] touch-manipulation">+10s</button>
            </div>
            <div className="flex items-center gap-1 text-[11px]">
              {[0.75, 1, 1.25, 1.5].map((r) => (
                <button key={r} type="button" onClick={() => setPlaybackRate(r)} className={`px-2 py-1 sm:py-0.5 rounded border touch-manipulation ${playbackRate === r ? theme.accentSoft : ''}`}>{r}x</button>
              ))}
              <button type="button" onClick={() => setIsLooping((l) => !l)} className={`p-1.5 rounded border touch-manipulation ${isLooping ? theme.accentSoft : ''}`} aria-label="Lặp lại"><Repeat className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
});

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => safeStorageGet(STORAGE_KEYS.THEME, false));
  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.THEME, darkMode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', darkMode ? '#1A1918' : '#FAF8F4');
  }, [darkMode]);

  const [users] = useState<UserAccount[]>(() => safeStorageGet<UserAccount[]>(STORAGE_KEYS.USERS, []));
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() =>
    isSupabaseConfigured ? null : safeStorageGet(STORAGE_KEYS.SESSION, null)
  );
  const [authChecking, setAuthChecking] = useState<boolean>(isSupabaseConfigured);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'toc' | 'notes'>('toc');
  const [searchQuery, setSearchQuery] = useState('');
  const [noteSearch, setNoteSearch] = useState('');
  const [noteFilterBook, setNoteFilterBook] = useState<'ALL' | 'CURRENT'>('ALL');
  const [expandedVolumes, setExpandedVolumes] = useState<Record<string, boolean>>({ 'quyen-1': true });

  const allBooks = useMemo(() => CURRICULUM_DATA.flatMap((v) => v.books), []);
  const [progress, setProgress] = useState<UserProgress>({
    completedIds: [], lastBookId: allBooks[0]?.id || null, lastViewFormat: 'html', pdfPages: {},
  });
  const [notes, setNotes] = useState<UserNote[]>([]);
  const [noteMode, setNoteMode] = useState(false);
  const [activeNoteDraft, setActiveNoteDraft] = useState<NoteDraft | null>(null);
  const [noteSaving, setNoteSaving] = useState(false);
  const [lookupReq, setLookupReq] = useState<LookupRequest | null>(null);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupTab, setLookupTab] = useState<'word' | 'sentence'>('word');
  const [highlightColor, setHighlightColor] = useState<NoteColor>('amber');
  const [highlightSaving, setHighlightSaving] = useState(false);
  const [onlineTranslation, setOnlineTranslation] = useState<string | null>(null);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [fetchedPinyin, setFetchedPinyin] = useState<string | null>(null);
  const [lookupAutoSpeak, setLookupAutoSpeak] = useState<boolean>(() =>
    safeStorageGet(STORAGE_KEYS.LOOKUP_AUTO_SPEAK, true)
  );
  const [lookupSpeaking, setLookupSpeaking] = useState(false);
  const [lookupPos, setLookupPos] = useState<{ x: number; y: number } | null>(null);
  const lookupCardRef = useRef<HTMLDivElement | null>(null);
  const lookupDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const [activeBookId, setActiveBookId] = useState<string>(allBooks[0]?.id || '');
  const [viewFormat, setViewFormat] = useState<'html' | 'pdf'>('html');
  const [pdfZoom, setPdfZoom] = useState(100);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfNumPages, setPdfNumPages] = useState(1);
  const [jumpTarget, setJumpTarget] = useState(1);
  const [jumpSignal, setJumpSignal] = useState(0);
  const [htmlScrollPage, setHtmlScrollPage] = useState<number | null>(null);
  const [htmlScrollPct, setHtmlScrollPct] = useState<number | null>(null);
  const [htmlScrollSignal, setHtmlScrollSignal] = useState(0);
  const [pageInput, setPageInput] = useState('1');
  const [protectionToast, setProtectionToast] = useState('');

  const readerMainRef = useRef<HTMLElement | null>(null);
  const htmlIframeRef = useRef<HTMLIFrameElement>(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const zoomRef = useRef<number>(100);
  const toastTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  const activeBook = useMemo(() => allBooks.find((b) => b.id === activeBookId) || allBooks[0], [allBooks, activeBookId]);
  const activeVolume = useMemo(() => CURRICULUM_DATA.find((v) => v.id === activeBook?.volumeId) || CURRICULUM_DATA[0], [activeBook]);

  const showBlockedNotice = useCallback((reason: string = 'general') => {
    const msg =
      reason === 'print'
        ? 'Cảnh báo: Tài liệu này không được phép tải xuống!'
        : 'Tài liệu chỉ dùng để học trực tuyến. Vui lòng không tải xuống.';
    setProtectionToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setProtectionToast(''), 3600);
  }, []);

  // Refs to access latest book/notes inside iframe postMessage listener
  const latestStateRef = useRef({ activeBook, activeVolume, notes, currentUser });
  useEffect(() => {
    latestStateRef.current = { activeBook, activeVolume, notes, currentUser };
  }, [activeBook, activeVolume, notes, currentUser]);

  // Global anti-print, anti-save, anti-devtools & iframe note messages
  useEffect(() => {
    const originalPrint = window.print;
    window.print = () => {
      showBlockedNotice('print');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = (e.key || '').toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      if (
        (ctrl && (k === 'p' || k === 's' || k === 'u')) ||
        k === 'f12' ||
        (ctrl && e.shiftKey && (k === 'i' || k === 'j' || k === 'c'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        showBlockedNotice(k === 'p' ? 'print' : 'general');
      }
    };

    const onBeforePrint = (e: Event) => {
      e.preventDefault();
      showBlockedNotice('print');
    };

    const onMessage = (e: MessageEvent) => {
      const d = e.data;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'DUONGDAI_BLOCKED_ACTION') {
        showBlockedNotice(d.reason || 'general');
      } else if (d.type === 'DUONGDAI_HTML_ADD_NOTE') {
        const { activeBook: b, activeVolume: v } = latestStateRef.current;
        if (!b || !v) return;
        setActiveNoteDraft({
          bookId: b.id,
          bookTitle: b.bookType === 'sgk' ? 'Sách giáo khoa' : 'Sách bài tập',
          volumeTitle: v.titleVi,
          format: 'html',
          page: typeof d.page === 'number' ? d.page : undefined,
          xPct: d.xPct,
          yPct: d.yPct,
          color: 'amber',
          content: '',
        });
      } else if (d.type === 'DUONGDAI_HTML_OPEN_NOTE') {
        const found = latestStateRef.current.notes.find((n) => n.id === d.noteId);
        if (found) setActiveNoteDraft({ ...found });
      } else if (d.type === 'DUONGDAI_HTML_LOOKUP' && d.word) {
        setLookupReq({
          word: d.word,
          sentence: d.sentence || d.word,
          format: 'html',
          page: typeof d.page === 'number' ? d.page : undefined,
          xPct: d.xPct,
          yPct: d.yPct,
          highlightRect: d.highlightRect || undefined,
        });
        setLookupQuery(d.word);
        setLookupTab('word');
        setOnlineTranslation(null);
      } else if (d.type === 'DUONGDAI_HTML_TOGGLE_BOOKMARK' && typeof d.page === 'number') {
        const curBook = latestStateRef.current.activeBook;
        if (curBook) {
          const bmKey = `__bm:${curBook.id}`;
          const tsKey = `__bm_ts:${curBook.id}`;
          setProgress((prev) => {
            const already = prev.pdfPages[bmKey] === d.page;
            const nextPdfPages = { ...prev.pdfPages };
            if (already) {
              delete nextPdfPages[bmKey];
              delete nextPdfPages[tsKey];
            } else {
              nextPdfPages[bmKey] = d.page;
              nextPdfPages[tsKey] = Date.now();
            }
            const next: UserProgress = { ...prev, pdfPages: nextPdfPages };
            const u = latestStateRef.current.currentUser;
            if (u) {
              safeStorageSet(STORAGE_KEYS.PROGRESS_PREFIX + u.id, next);
              if (supabase) {
                supabase.from('user_progress').upsert(
                  {
                    user_id: u.id,
                    completed_ids: next.completedIds,
                    last_book_id: next.lastBookId,
                    last_view_format: next.lastViewFormat,
                    pdf_pages: next.pdfPages,
                    updated_at: new Date().toISOString(),
                  },
                  { onConflict: 'user_id' }
                ).then(() => { });
              }
            }
            return next;
          });
        }
      } else if (d.type === 'DUONGDAI_HTML_PAGE_CHANGE' && typeof d.page === 'number' && d.page >= 1) {
        const curBook = latestStateRef.current.activeBook;
        if (curBook) {
          setProgress((prev) => {
            if (prev.pdfPages[curBook.id] === d.page) return prev;
            const next: UserProgress = {
              ...prev,
              pdfPages: { ...prev.pdfPages, [curBook.id]: d.page },
            };
            const u = latestStateRef.current.currentUser;
            if (u) {
              safeStorageSet(STORAGE_KEYS.PROGRESS_PREFIX + u.id, next);
              if (supabase) {
                if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
                syncTimerRef.current = window.setTimeout(() => {
                  supabase!
                    .from('user_progress')
                    .upsert(
                      {
                        user_id: u.id,
                        completed_ids: next.completedIds,
                        last_book_id: next.lastBookId,
                        last_view_format: next.lastViewFormat,
                        pdf_pages: next.pdfPages,
                        updated_at: new Date().toISOString(),
                      },
                      { onConflict: 'user_id' }
                    )
                    .then(() => { });
                }, 900);
              }
            }
            return next;
          });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('beforeprint', onBeforePrint, true);
    window.addEventListener('message', onMessage);

    return () => {
      window.print = originalPrint;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('beforeprint', onBeforePrint, true);
      window.removeEventListener('message', onMessage);
    };
  }, [showBlockedNotice]);

  // Supabase Auth session listener
  useEffect(() => {
    if (!supabase) {
      setAuthChecking(false);
      return;
    }

    let active = true;
    const mapUser = (u: any): UserAccount => ({
      id: u.id,
      email: u.email || '',
      name: (u.user_metadata?.full_name as string) || (u.email ? u.email.split('@')[0] : 'Học viên'),
    });

    const setStableUser = (nextUser: UserAccount | null) => {
      setCurrentUser((prev) => {
        if (!prev && !nextUser) return prev;
        if (prev && nextUser && prev.id === nextUser.id && prev.email === nextUser.email && prev.name === nextUser.name) {
          return prev;
        }
        return nextUser;
      });
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setStableUser(data.session?.user ? mapUser(data.session.user) : null);
      setAuthChecking(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setStableUser(session?.user ? mapUser(session.user) : null);
      setAuthChecking(false);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);



  // Load user progress & private notes from Supabase (or per-user localStorage fallback)
  useEffect(() => {
    if (!currentUser) {
      setNotes([]);
      return;
    }
    let cancelled = false;

    const applySavedProgress = (saved: UserProgress) => {
      if (cancelled) return;
      setProgress(saved);
      const target =
        (saved.lastBookId && allBooks.find((b) => b.id === saved.lastBookId)) ||
        allBooks[0];
      if (target) {
        const fmt: 'html' | 'pdf' = target.htmlPath
          ? (saved.lastViewFormat === 'pdf' && target.pdfPath ? 'pdf' : 'html')
          : 'pdf';
        setActiveBookId(target.id);
        setViewFormat(fmt);
        const lastReadPage = saved.pdfPages[target.id] || 1;
        setPdfPage(lastReadPage);
        setPageInput(String(lastReadPage));
        if (fmt === 'html') {
          if (lastReadPage > 1) {
            setHtmlScrollPage(lastReadPage);
            setHtmlScrollPct(null);
            setHtmlScrollSignal((s) => s + 1);
          } else {
            setHtmlScrollPage(null);
            setHtmlScrollPct(null);
          }
        } else if (lastReadPage > 1) {
          setJumpTarget(lastReadPage);
          setJumpSignal((s) => s + 1);
        }
      }
    };

    const localProgress = safeStorageGet<UserProgress>(STORAGE_KEYS.PROGRESS_PREFIX + currentUser.id, {
      completedIds: [], lastBookId: allBooks[0]?.id || null, lastViewFormat: 'html', pdfPages: {},
    });
    const localNotes = safeStorageGet<UserNote[]>(STORAGE_KEYS.NOTES_PREFIX + currentUser.id, []);

    if (!supabase) {
      applySavedProgress(localProgress);
      setNotes(localNotes);
      return;
    }

    supabase
      .from('user_progress')
      .select('completed_ids, last_book_id, last_view_format, pdf_pages')
      .eq('user_id', currentUser.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        if (data) {
          const remote: UserProgress = {
            completedIds: Array.isArray(data.completed_ids) ? data.completed_ids : [],
            lastBookId: data.last_book_id || allBooks[0]?.id || null,
            lastViewFormat: data.last_view_format === 'pdf' ? 'pdf' : 'html',
            pdfPages: (data.pdf_pages && typeof data.pdf_pages === 'object') ? data.pdf_pages : {},
          };
          safeStorageSet(STORAGE_KEYS.PROGRESS_PREFIX + currentUser.id, remote);
          applySavedProgress(remote);
        } else {
          applySavedProgress(localProgress);
        }
      });

    supabase
      .from('user_notes')
      .select('id, book_id, book_title, volume_title, format, page, x_pct, y_pct, color, content, created_at, updated_at')
      .eq('user_id', currentUser.id)
      .order('updated_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error && Array.isArray(data)) {
          const mapped: UserNote[] = data.map((row: any) => ({
            id: row.id,
            bookId: row.book_id,
            bookTitle: row.book_title,
            volumeTitle: row.volume_title,
            format: row.format === 'pdf' ? 'pdf' : 'html',
            page: typeof row.page === 'number' ? row.page : undefined,
            xPct: typeof row.x_pct === 'number' ? row.x_pct : undefined,
            yPct: typeof row.y_pct === 'number' ? row.y_pct : undefined,
            color: (row.color in NOTE_COLOR_MAP ? row.color : 'amber') as NoteColor,
            content: row.content || '',
            createdAt: row.created_at || new Date().toISOString(),
            updatedAt: row.updated_at || new Date().toISOString(),
          }));
          safeStorageSet(STORAGE_KEYS.NOTES_PREFIX + currentUser.id, mapped);
          setNotes(mapped);
        } else {
          setNotes(localNotes);
        }
      });

    return () => { cancelled = true; };
  }, [currentUser, allBooks]);

  const updateProgress = useCallback((updater: (prev: UserProgress) => UserProgress) => {
    setProgress((prev) => {
      const next = updater(prev);
      if (currentUser) {
        safeStorageSet(STORAGE_KEYS.PROGRESS_PREFIX + currentUser.id, next);
        if (supabase) {
          if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
          const uid = currentUser.id;
          syncTimerRef.current = window.setTimeout(() => {
            supabase
              ?.from('user_progress')
              .upsert(
                {
                  user_id: uid,
                  completed_ids: next.completedIds,
                  last_book_id: next.lastBookId,
                  last_view_format: next.lastViewFormat,
                  pdf_pages: next.pdfPages,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'user_id' }
              )
              .then(() => { });
          }, 600);
        }
      }
      return next;
    });
  }, [currentUser]);

  const saveNoteDraft = async () => {
    if (!currentUser || !activeNoteDraft) return;
    const trimmed = activeNoteDraft.content.trim();
    if (!trimmed) return;

    setNoteSaving(true);
    const now = new Date().toISOString();
    const existing = activeNoteDraft.id ? notes.find((n) => n.id === activeNoteDraft.id) : undefined;
    const savedNote: UserNote = {
      id: existing?.id || `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bookId: activeNoteDraft.bookId,
      bookTitle: activeNoteDraft.bookTitle,
      volumeTitle: activeNoteDraft.volumeTitle,
      format: activeNoteDraft.format,
      page: activeNoteDraft.page,
      xPct: activeNoteDraft.xPct,
      yPct: activeNoteDraft.yPct,
      color: activeNoteDraft.color,
      content: trimmed,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const nextNotes = [savedNote, ...notes.filter((n) => n.id !== savedNote.id)];
    setNotes(nextNotes);
    safeStorageSet(STORAGE_KEYS.NOTES_PREFIX + currentUser.id, nextNotes);

    if (supabase) {
      await supabase.from('user_notes').upsert(
        {
          id: savedNote.id,
          user_id: currentUser.id,
          book_id: savedNote.bookId,
          book_title: savedNote.bookTitle,
          volume_title: savedNote.volumeTitle,
          format: savedNote.format,
          page: savedNote.page ?? null,
          x_pct: savedNote.xPct ?? null,
          y_pct: savedNote.yPct ?? null,
          color: savedNote.color,
          content: savedNote.content,
          created_at: savedNote.createdAt,
          updated_at: savedNote.updatedAt,
        },
        { onConflict: 'id' }
      );
    }

    setNoteSaving(false);
    setActiveNoteDraft(null);
  };

  const deleteNoteById = async (noteId: string) => {
    if (!currentUser) return;
    const nextNotes = notes.filter((n) => n.id !== noteId);
    setNotes(nextNotes);
    safeStorageSet(STORAGE_KEYS.NOTES_PREFIX + currentUser.id, nextNotes);
    if (activeNoteDraft?.id === noteId) setActiveNoteDraft(null);

    if (supabase) {
      await supabase.from('user_notes').delete().eq('id', noteId).eq('user_id', currentUser.id);
    }
  };

  const jumpToNoteLocation = (note: UserNote) => {
    const targetBook = allBooks.find((b) => b.id === note.bookId);
    if (targetBook) {
      setActiveBookId(targetBook.id);
      const targetFmt: 'html' | 'pdf' =
        note.format === 'pdf' && targetBook.pdfPath
          ? 'pdf'
          : targetBook.htmlPath
            ? 'html'
            : 'pdf';
      setViewFormat(targetFmt);
      if (targetFmt === 'pdf' && note.page) {
        setPdfPage(note.page);
        setPageInput(String(note.page));
        setJumpTarget(note.page);
        window.setTimeout(() => setJumpSignal((s) => s + 1), 220);
      } else if (targetFmt === 'html' && (typeof note.page === 'number' || typeof note.yPct === 'number')) {
        setHtmlScrollPage(typeof note.page === 'number' ? note.page : null);
        setHtmlScrollPct(typeof note.yPct === 'number' ? note.yPct : null);
        window.setTimeout(() => setHtmlScrollSignal((s) => s + 1), 220);
      }
      setMobileDrawerOpen(false);
    }
  };

  const openQuickNote = () => {
    if (!activeBook || !activeVolume) return;
    setActiveNoteDraft({
      bookId: activeBook.id,
      bookTitle: activeBook.bookType === 'sgk' ? 'Sách giáo khoa' : 'Sách bài tập',
      volumeTitle: activeVolume.titleVi,
      format: viewFormat,
      page: viewFormat === 'pdf' ? pdfPage : undefined,
      xPct: 86,
      yPct: 12,
      color: 'amber',
      content: '',
    });
  };

  useEffect(() => {
    zoomRef.current = pdfZoom;
  }, [pdfZoom]);

  const attachZoomGestures = (target: HTMLElement | Document | null) => {
    if (!target) return () => { };
    let pendingZoom: number | null = null;
    let zoomRaf = 0;

    const scheduleZoom = (nextZoom: number) => {
      const clamped = Math.max(50, Math.min(250, Math.round(nextZoom)));
      if (clamped === zoomRef.current && pendingZoom === null) return;
      pendingZoom = clamped;
      if (!zoomRaf) {
        zoomRaf = requestAnimationFrame(() => {
          zoomRaf = 0;
          if (pendingZoom !== null) {
            const val = pendingZoom;
            pendingZoom = null;
            setPdfZoom((prev) => (prev === val ? prev : val));
          }
        });
      }
    };

    const onWheel = (e: Event) => {
      const we = e as WheelEvent;
      if (!we.ctrlKey && !we.metaKey) return;
      we.preventDefault();
      const base = pendingZoom ?? zoomRef.current;
      const step = we.deltaY < 0 ? 10 : -10;
      scheduleZoom(base + step);
    };
    const getDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
    const onTouchStart = (e: Event) => {
      const te = e as TouchEvent;
      if (te.touches.length === 2) {
        pinchRef.current = { dist: getDist(te.touches[0], te.touches[1]), startZoom: zoomRef.current };
      }
    };
    const onTouchMove = (e: Event) => {
      const te = e as TouchEvent;
      if (te.touches.length === 2 && pinchRef.current) {
        te.preventDefault();
        const ratio = getDist(te.touches[0], te.touches[1]) / Math.max(10, pinchRef.current.dist);
        scheduleZoom(pinchRef.current.startZoom * ratio);
      }
    };
    const onTouchEnd = () => { pinchRef.current = null; };

    target.addEventListener('wheel', onWheel, { passive: false });
    target.addEventListener('touchstart', onTouchStart, { passive: true });
    target.addEventListener('touchmove', onTouchMove, { passive: false });
    target.addEventListener('touchend', onTouchEnd);
    target.addEventListener('touchcancel', onTouchEnd);

    return () => {
      if (zoomRaf) cancelAnimationFrame(zoomRaf);
      target.removeEventListener('wheel', onWheel);
      target.removeEventListener('touchstart', onTouchStart);
      target.removeEventListener('touchmove', onTouchMove);
      target.removeEventListener('touchend', onTouchEnd);
      target.removeEventListener('touchcancel', onTouchEnd);
    };
  };

  useEffect(() => {
    return attachZoomGestures(readerMainRef.current);
  }, [currentUser]);

  const handleHtmlIframeLoad = useCallback(() => {
    try {
      const doc = htmlIframeRef.current?.contentDocument;
      if (doc) attachZoomGestures(doc);
    } catch { }
  }, []);

  const handleLookupWord = useCallback((req: LookupRequest) => {
    setLookupReq(req);
    setLookupQuery(req.word);
    setLookupTab('word');
    setOnlineTranslation(null);
  }, []);

  const openManualLookup = useCallback(() => {
    setLookupReq({
      word: '',
      sentence: '',
      format: viewFormat,
      page: viewFormat === 'pdf' ? pdfPage : undefined,
      xPct: 86,
      yPct: 14,
    });
    setLookupQuery('');
    setLookupTab('word');
    setOnlineTranslation(null);
  }, [viewFormat, pdfPage]);

  const activeLookupText = useMemo(() => {
    if (!lookupReq) return '';
    if (lookupTab === 'sentence' && lookupReq.sentence) return lookupReq.sentence;
    return lookupQuery.trim() || lookupReq.word;
  }, [lookupReq, lookupTab, lookupQuery]);

  const offlineLookup = useMemo(() => lookupOfflineDict(activeLookupText), [activeLookupText]);

  useEffect(() => {
    if (!lookupReq || !activeLookupText) {
      setOnlineTranslation(null);
      setOnlineLoading(false);
      setFetchedPinyin(null);
      return;
    }

    let cancelled = false;

    if (offlineLookup.exact?.pinyin) {
      setFetchedPinyin(offlineLookup.exact.pinyin);
    } else {
      setFetchedPinyin(null);
      lookupTaiwanPinyin(activeLookupText).then((py) => {
        if (!cancelled) setFetchedPinyin(py);
      });
    }

    if (lookupTab === 'word' && offlineLookup.exact) {
      setOnlineTranslation(null);
      setOnlineLoading(false);
      return () => { cancelled = true; };
    }

    setOnlineLoading(true);
    setOnlineTranslation(null);
    translateFreeOnline(activeLookupText).then((res) => {
      if (cancelled) return;
      setOnlineTranslation(res);
      setOnlineLoading(false);
    });
    return () => { cancelled = true; };
  }, [lookupReq, activeLookupText, lookupTab, offlineLookup.exact]);

  const saveLookupToNote = () => {
    if (!lookupReq || !activeBook || !activeVolume) return;
    const target = activeLookupText;
    if (!target) return;
    const parts: string[] = [];
    if (offlineLookup.exact) {
      parts.push(`${offlineLookup.exact.zh} (${offlineLookup.exact.pinyin}): ${offlineLookup.exact.vi}`);
    } else {
      parts.push(fetchedPinyin ? `${target} (${fetchedPinyin})` : target);
      if (onlineTranslation) parts.push(`→ ${onlineTranslation}`);
      if (offlineLookup.breakdown.length > 0) {
        parts.push(
          offlineLookup.breakdown.map((b: DictEntry) => `${b.zh} (${b.pinyin}): ${b.vi}`).join(' · ')
        );
      }
    }
    setActiveNoteDraft({
      bookId: activeBook.id,
      bookTitle: activeBook.bookType === 'sgk' ? 'Sách giáo khoa' : 'Sách bài tập',
      volumeTitle: activeVolume.titleVi,
      format: lookupReq.format,
      page: lookupReq.page,
      xPct: lookupReq.xPct ?? 86,
      yPct: lookupReq.yPct ?? 14,
      color: highlightColor,
      content: parts.join('\n'),
    });
    setLookupReq(null);
  };

  const speakChinese = useCallback((rawText: string) => {
    const clean = (rawText || '').trim();
    if (!clean || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'zh-TW';
      utter.rate = 0.92;
      const voices = synth.getVoices();
      const preferred =
        voices.find((v) => /zh[-_]TW/i.test(v.lang) && /meijia|yating|hsiaochen|taiwan/i.test(v.name)) ||
        voices.find((v) => /zh[-_]TW/i.test(v.lang)) ||
        voices.find((v) => /zh[-_]Hant/i.test(v.lang)) ||
        voices.find((v) => /^zh/i.test(v.lang));
      if (preferred) utter.voice = preferred;
      utter.onstart = () => setLookupSpeaking(true);
      utter.onend = () => setLookupSpeaking(false);
      utter.onerror = () => setLookupSpeaking(false);
      synth.speak(utter);
    } catch {
      setLookupSpeaking(false);
    }
  }, []);

  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.LOOKUP_AUTO_SPEAK, lookupAutoSpeak);
  }, [lookupAutoSpeak]);

  useEffect(() => {
    if (!lookupReq || !lookupAutoSpeak) return;
    const target = activeLookupText.trim();
    if (!target || !hasChineseChar(target)) return;
    const timer = window.setTimeout(() => {
      speakChinese(target);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [lookupReq, activeLookupText, lookupAutoSpeak, speakChinese]);

  useEffect(() => {
    if (!lookupReq && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { }
      setLookupSpeaking(false);
    }
  }, [lookupReq]);

  const handleLookupDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, a')) return;
    const card = lookupCardRef.current;
    if (!card) return;
    e.preventDefault();
    const rect = card.getBoundingClientRect();
    lookupDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };

    const onMove = (ev: PointerEvent) => {
      const drag = lookupDragRef.current;
      const el = lookupCardRef.current;
      if (!drag || !el) return;
      const w = el.offsetWidth || 380;
      const h = el.offsetHeight || 260;
      const nextX = Math.max(8, Math.min(window.innerWidth - w - 8, drag.origX + (ev.clientX - drag.startX)));
      const nextY = Math.max(8, Math.min(window.innerHeight - h - 8, drag.origY + (ev.clientY - drag.startY)));
      setLookupPos({ x: Math.round(nextX), y: Math.round(nextY) });
    };

    const onUp = () => {
      lookupDragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  useEffect(() => {
    if (!lookupPos) return;
    const onResize = () => {
      const el = lookupCardRef.current;
      const w = el?.offsetWidth || 380;
      const h = el?.offsetHeight || 260;
      setLookupPos((prev) =>
        prev
          ? {
            x: Math.max(8, Math.min(window.innerWidth - w - 8, prev.x)),
            y: Math.max(8, Math.min(window.innerHeight - h - 8, prev.y)),
          }
          : null
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [lookupPos]);

  const saveLookupHighlight = async () => {
    if (!currentUser || !lookupReq?.highlightRect || !activeBook || !activeVolume) return;
    const target = activeLookupText;
    if (!target) return;
    setHighlightSaving(true);
    try {
      const parts: string[] = [];
      if (offlineLookup.exact) {
        parts.push(`${offlineLookup.exact.zh} (${offlineLookup.exact.pinyin}): ${offlineLookup.exact.vi}`);
      } else {
        parts.push(fetchedPinyin ? `${target} (${fetchedPinyin})` : target);
        if (onlineTranslation) parts.push(`→ ${onlineTranslation}`);
      }
      const hlRect = lookupReq.highlightRect;
      const hToken =
        typeof hlRect.page === 'number' && hlRect.heightPct
          ? `${hlRect.heightPct}`
          : hlRect.heightPx
            ? `${hlRect.heightPx}px`
            : `${hlRect.heightPct}`;
      const contentWithMeta = `${parts.join(' ')}\n[hl:${hlRect.widthPct},${hToken}]`;
      const nowIso = new Date().toISOString();
      const noteId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `hl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const savedNote: UserNote = {
        id: noteId,
        bookId: activeBook.id,
        bookTitle: activeBook.bookType === 'sgk' ? 'Sách giáo khoa' : 'Sách bài tập',
        volumeTitle: activeVolume.titleVi,
        format: lookupReq.format,
        page: lookupReq.page,
        xPct: hlRect.leftPct,
        yPct: hlRect.topPct,
        color: highlightColor,
        content: contentWithMeta,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextNotes = [savedNote, ...notes];
      setNotes(nextNotes);
      safeStorageSet(`${STORAGE_KEYS.NOTES_PREFIX}${currentUser.id}`, nextNotes);

      if (supabase) {
        await supabase.from('user_notes').upsert(
          {
            id: savedNote.id,
            user_id: currentUser.id,
            book_id: savedNote.bookId,
            book_title: savedNote.bookTitle,
            volume_title: savedNote.volumeTitle,
            format: savedNote.format,
            page: savedNote.page ?? null,
            x_pct: savedNote.xPct ?? null,
            y_pct: savedNote.yPct ?? null,
            color: savedNote.color,
            content: savedNote.content,
            updated_at: savedNote.updatedAt,
          },
          { onConflict: 'id' }
        );
      }
      setLookupReq(null);
    } finally {
      setHighlightSaving(false);
    }
  };

  const selectBook = (book: BookItem) => {
    const nextFmt: 'html' | 'pdf' = book.htmlPath ? 'html' : 'pdf';
    setActiveBookId(book.id);
    setViewFormat(nextFmt);
    const savedPage = progress.pdfPages[book.id] || 1;
    setPdfPage(savedPage);
    setPageInput(String(savedPage));
    setPdfNumPages(1);
    if (nextFmt === 'html') {
      setHtmlScrollPage(savedPage > 1 ? savedPage : null);
      setHtmlScrollPct(null);
      if (savedPage > 1) setHtmlScrollSignal((s) => s + 1);
    } else if (savedPage > 1) {
      setJumpTarget(savedPage);
      setJumpSignal((s) => s + 1);
    }
    setMobileDrawerOpen(false);
    updateProgress((p) => ({ ...p, lastBookId: book.id, lastViewFormat: nextFmt }));
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const em = authEmail.trim().toLowerCase();
    if (!em || !authPassword) {
      return setAuthError('Vui lòng nhập đầy đủ email và mật khẩu.');
    }

    if (supabase) {
      setAuthSubmitting(true);
      try {
        const { error } = await supabase.auth.signInWithPassword({ email: em, password: authPassword });
        if (error) setAuthError(error.message === 'Invalid login credentials' ? 'Sai email hoặc mật khẩu.' : error.message);
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }

    const found = users.find((u) => u.email.toLowerCase() === em && u.password === authPassword);
    if (!found) return setAuthError('Sai email hoặc mật khẩu.');
    setCurrentUser(found);
    safeStorageSet(STORAGE_KEYS.SESSION, found);
  };

  const handleLogout = async () => {
    setActiveNoteDraft(null);
    setNoteMode(false);
    setNotes([]);
    if (supabase) {
      await supabase.auth.signOut();
    } else {
      setCurrentUser(null);
      safeStorageSet(STORAGE_KEYS.SESSION, null);
    }
  };

  const theme = darkMode
    ? { bgMain: 'bg-[#1A1918] text-[#E6E2DA]', bgSidebar: 'bg-[#22211F] border-[#33312E]', bgSurface: 'bg-[#252422] border-[#353330]', bgSurfaceHover: 'hover:bg-[#2E2C29]', bgActive: 'bg-[#2E3842] text-[#E6E2DA]', bgInput: 'bg-[#1A1918] border-[#3A3834] text-[#E6E2DA]', textMuted: 'text-[#A8A298]', borderSubtle: 'border-[#33312E]', accentText: 'text-[#7BB0DF]', accentBg: 'bg-[#2B5B84] hover:bg-[#346C9C] text-[#FAF8F4]', accentSoft: 'bg-[#2B5B84]/20 text-[#8FC0EB] border-[#2B5B84]/40' }
    : { bgMain: 'bg-[#FAF8F4] text-[#2C2A29]', bgSidebar: 'bg-[#F3EFE6] border-[#E4DDD0]', bgSurface: 'bg-[#FFFFFF] border-[#E6DFD3]', bgSurfaceHover: 'hover:bg-[#EAE3D6]/70', bgActive: 'bg-[#E5EDF4] text-[#1D3E5A]', bgInput: 'bg-[#FAF8F4] border-[#DDD5C7] text-[#2C2A29]', textMuted: 'text-[#6E685F]', borderSubtle: 'border-[#E4DDD0]', accentText: 'text-[#2B5B84]', accentBg: 'bg-[#2B5B84] hover:bg-[#234A6C] text-[#FAF8F4]', accentSoft: 'bg-[#E8F0F7] text-[#2B5B84] border-[#C8DAEB]' };

  const renderPrintOnlyWatermark = () => (
    <div className="print-only-watermark" aria-hidden="true">
      {Array.from({ length: 12 }).map((_, idx) => (
        <span
          key={idx}
          style={{
            transform: 'rotate(-24deg)',
            fontSize: '18px',
            fontWeight: 700,
            letterSpacing: '0.08em',
            opacity: 0.25,
            whiteSpace: 'nowrap',
          }}
        >
          {COPYRIGHT_WATERMARK}
        </span>
      ))}
    </div>
  );

  const currentBookPdfNotes = useMemo(
    () => notes.filter((n) => n.bookId === activeBook?.id && n.format === 'pdf'),
    [notes, activeBook?.id]
  );
  const currentBookHtmlNotes = useMemo(
    () => notes.filter((n) => n.bookId === activeBook?.id && n.format === 'html'),
    [notes, activeBook?.id]
  );

  const currentBookmarkedPage = activeBook ? (progress.pdfPages[`__bm:${activeBook.id}`] || null) : null;

  const togglePageBookmark = useCallback(
    (pageNum: number) => {
      if (!activeBook) return;
      const bmKey = `__bm:${activeBook.id}`;
      const tsKey = `__bm_ts:${activeBook.id}`;
      updateProgress((prev) => {
        const nextPdfPages = { ...prev.pdfPages };
        if (nextPdfPages[bmKey] === pageNum) {
          delete nextPdfPages[bmKey];
          delete nextPdfPages[tsKey];
        } else {
          nextPdfPages[bmKey] = pageNum;
          nextPdfPages[tsKey] = Date.now();
        }
        return { ...prev, pdfPages: nextPdfPages };
      });
    },
    [activeBook, updateProgress]
  );

  const jumpToBookmarkedPage = useCallback(() => {
    if (!currentBookmarkedPage) return;
    if (viewFormat === 'html' && activeBook?.htmlPath) {
      setHtmlScrollPage(currentBookmarkedPage);
      setHtmlScrollPct(null);
      setHtmlScrollSignal((s) => s + 1);
    } else if (activeBook?.pdfPath) {
      setPdfPage(currentBookmarkedPage);
      setPageInput(String(currentBookmarkedPage));
      setJumpTarget(currentBookmarkedPage);
      setJumpSignal((s) => s + 1);
    }
  }, [currentBookmarkedPage, viewFormat, activeBook]);

  if (authChecking) {
    return (
      <>
        {renderPrintOnlyWatermark()}
        <div className={`screen-only-app app-shell safe-top safe-bottom flex items-center justify-center p-4 text-sm ${theme.bgMain}`}>
          Đang kiểm tra phiên đăng nhập...
        </div>
      </>
    );
  }

  if (!currentUser) {
    return (
      <>
        {renderPrintOnlyWatermark()}
        <div className={`screen-only-app min-h-[100dvh] safe-top safe-bottom flex items-center justify-center p-4 ${theme.bgMain}`}>
          <div className={`w-full max-w-md rounded-2xl border p-6 sm:p-7 shadow-sm ${theme.bgSurface}`}>
            <div className="flex items-center gap-3 mb-5">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${theme.accentBg}`}><BookOpen className="w-5 h-5" /></div>
              <div className="min-w-0">
                <h1 className="text-lg font-semibold truncate">Thư Viện Đương Đại</h1>
                <p className={`text-xs ${theme.textMuted}`}>當代中文課程 · 6 Quyển (SGK, SBT & Audio)</p>
              </div>
            </div>
            <div className={`mb-4 rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed flex items-start gap-2 ${darkMode ? 'bg-amber-950/30 border-amber-800/50 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Vui lòng học trực tuyến, không tải xuống, chụp ảnh, quay màn hình. Xin cảm ơn!
              </span>
            </div>
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              <input type="email" inputMode="email" autoCapitalize="none" placeholder="Email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} className={`w-full px-3 py-2.5 rounded-lg border text-base sm:text-sm ${theme.bgInput}`} />
              <input type="password" placeholder="Mật khẩu" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} className={`w-full px-3 py-2.5 rounded-lg border text-base sm:text-sm ${theme.bgInput}`} />
              {authError && <p className="text-xs text-red-500">{authError}</p>}
              <button type="submit" disabled={authSubmitting} className={`w-full py-2.5 rounded-lg text-sm font-medium touch-manipulation disabled:opacity-60 ${theme.accentBg}`}>
                {authSubmitting ? 'Đang xử lý...' : 'Đăng nhập'}
              </button>
            </form>
          </div>
        </div>
      </>
    );
  }

  const normalizedQ = searchQuery.trim().toLowerCase();
  const filteredVolumes = normalizedQ
    ? CURRICULUM_DATA.map((v) => ({ ...v, books: v.books.filter((b) => [v.titleVi, b.titleVi, b.titleZh, ...b.keywords].join(' ').toLowerCase().includes(normalizedQ)) })).filter((v) => v.books.length > 0)
    : CURRICULUM_DATA;
  const availableBookIdSet = new Set(allBooks.map((b) => b.id));
  const completedCount = progress.completedIds.filter((id) => availableBookIdSet.has(id)).length;
  const totalPct = allBooks.length ? Math.round((completedCount / allBooks.length) * 100) : 0;

  const filteredNotebook = notes.filter((n) => {
    if (noteFilterBook === 'CURRENT' && n.bookId !== activeBook?.id) return false;
    const q = noteSearch.trim().toLowerCase();
    if (!q) return true;
    return [n.content, n.bookTitle, n.volumeTitle, n.page ? `trang ${n.page}` : 'html']
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const renderSidebar = () => (
    <div className="flex flex-col h-full safe-top safe-bottom">
      <div className={`px-4 py-3 border-b flex items-center justify-between ${theme.borderSubtle}`}>
        <div className="flex items-center gap-2"><BookMarked className={`w-5 h-5 ${theme.accentText}`} /><span className="text-sm font-semibold">Giáo trình Đương Đại</span></div>
        <button type="button" onClick={() => setMobileDrawerOpen(false)} className="lg:hidden p-2 -mr-1 touch-manipulation" aria-label="Đóng mục lục"><X className="w-5 h-5" /></button>
      </div>

      {/* Chuyển đổi giữa Mục lục sách & Sổ tay ghi chú */}
      <div className={`px-3 pt-2.5 pb-2 border-b ${theme.borderSubtle}`}>
        <div className={`grid grid-cols-2 p-0.5 rounded-lg border text-xs ${theme.bgMain}`}>
          <button
            type="button"
            onClick={() => setSidebarTab('toc')}
            className={`py-1.5 rounded-md font-medium touch-manipulation ${sidebarTab === 'toc' ? theme.bgSurface + ' shadow-sm' : theme.textMuted}`}
          >
            Mục lục
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('notes')}
            className={`py-1.5 rounded-md font-medium inline-flex items-center justify-center gap-1 touch-manipulation ${sidebarTab === 'notes' ? theme.bgSurface + ' shadow-sm' : theme.textMuted}`}
          >
            <StickyNote className="w-3.5 h-3.5" />
            <span>Sổ tay ({notes.length})</span>
          </button>
        </div>
      </div>

      {sidebarTab === 'toc' ? (
        <>
          <div className={`p-3 border-b space-y-2.5 ${theme.borderSubtle}`}>
            <div className="relative">
              <Search className={`w-4 h-4 absolute left-2.5 top-2.5 sm:top-2 ${theme.textMuted}`} />
              <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Tìm quyển, SGK, SBT..." className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-base sm:text-xs ${theme.bgInput}`} />
            </div>
            <div className="text-[11px] flex justify-between"><span className={theme.textMuted}>Tiến độ</span><span>{completedCount}/{allBooks.length} ({totalPct}%)</span></div>
            <div className="h-1.5 rounded-full bg-current/10 overflow-hidden"><div className="h-full bg-[#2B5B84]" style={{ width: `${totalPct}%` }} /></div>
          </div>
          <div className="flex-1 overflow-y-auto ios-scroll p-2 space-y-1">
            {filteredVolumes.map((vol) => {
              const open = Boolean(normalizedQ || expandedVolumes[vol.id]);
              return (
                <div key={vol.id}>
                  <button type="button" onClick={() => setExpandedVolumes((p) => ({ ...p, [vol.id]: !p[vol.id] }))} className={`w-full flex items-center justify-between px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold touch-manipulation ${theme.bgSurfaceHover}`}>
                    <span className="flex items-center gap-1">{open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{vol.titleVi} ({vol.cefr})</span>
                    <span className={theme.textMuted}>{vol.books.filter((b) => progress.completedIds.includes(b.id)).length}/{vol.books.length}</span>
                  </button>
                  {open && (
                    <div className="ml-3 pl-2 border-l border-current/15 mt-0.5 space-y-0.5">
                      {vol.books.map((book) => {
                        const done = progress.completedIds.includes(book.id);
                        return (
                          <button key={book.id} type="button" onClick={() => selectBook(book)} className={`w-full text-left px-2.5 py-2 sm:py-1.5 rounded-lg flex items-start gap-2 text-xs touch-manipulation ${book.id === activeBook?.id ? theme.bgActive : theme.bgSurfaceHover}`}>
                            {done ? <CheckCircle2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0 mt-0.5" /> : <Circle className={`w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0 mt-0.5 ${theme.textMuted}`} />}
                            <div className="min-w-0">
                              <div className="truncate font-medium">{book.bookType === 'sgk' ? 'Sách giáo khoa' : 'Sách bài tập'}</div>
                              {(book.audioTracks.length > 0 || Boolean(progress.pdfPages[`__bm:${book.id}`])) && (
                                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                  {book.audioTracks.length > 0 && (
                                    <span className={`text-[10px] inline-flex items-center gap-0.5 ${theme.textMuted}`}><Headphones className="w-2.5 h-2.5" />{book.audioTracks.length}</span>
                                  )}
                                  {progress.pdfPages[`__bm:${book.id}`] && (
                                    <span className="text-[10px] inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium">
                                      <Bookmark className="w-2.5 h-2.5 fill-current" />Tr. {progress.pdfPages[`__bm:${book.id}`]}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className={`p-3 border-b space-y-2 ${theme.borderSubtle}`}>
            <div className="relative">
              <Search className={`w-4 h-4 absolute left-2.5 top-2.5 sm:top-2 ${theme.textMuted}`} />
              <input type="text" value={noteSearch} onChange={(e) => setNoteSearch(e.target.value)} placeholder="Tìm ghi chú đã lưu..." className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-base sm:text-xs ${theme.bgInput}`} />
            </div>
            <div className="flex items-center justify-between gap-1.5 text-[11px]">
              <div className="flex gap-1">
                <button type="button" onClick={() => setNoteFilterBook('ALL')} className={`px-2 py-1 rounded border touch-manipulation ${noteFilterBook === 'ALL' ? theme.accentSoft : theme.bgSurface}`}>Tất cả</button>
                <button type="button" onClick={() => setNoteFilterBook('CURRENT')} className={`px-2 py-1 rounded border touch-manipulation ${noteFilterBook === 'CURRENT' ? theme.accentSoft : theme.bgSurface}`}>Sách này</button>
              </div>
              <button type="button" onClick={openQuickNote} className={`px-2 py-1 rounded inline-flex items-center gap-1 font-medium touch-manipulation ${theme.accentBg}`}>
                <Plus className="w-3 h-3" />Thêm
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto ios-scroll p-2.5 space-y-2">
            {filteredNotebook.length === 0 ? (
              <div className={`text-center py-8 px-3 text-xs space-y-2 ${theme.textMuted}`}>
                <StickyNote className="w-6 h-6 mx-auto opacity-40" />
                <p>Chưa có ghi chú nào.</p>
                <p className="text-[11px]">Bật nút <strong>Ghi chú</strong> trên thanh đọc rồi chạm vào vị trí bất kỳ trên trang PDF/HTML để ghim ghi chú riêng của bạn.</p>
              </div>
            ) : (
              filteredNotebook.map((note) => (
                <div key={note.id} className={`rounded-xl border p-2.5 space-y-1.5 text-xs ${theme.bgSurface}`}>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${NOTE_COLOR_MAP[note.color]?.dot || 'bg-amber-500'}`} />
                      <span className="font-semibold truncate">{note.volumeTitle} · {note.bookTitle === 'Sách giáo khoa' ? 'SGK' : 'SBT'}</span>
                    </div>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${NOTE_COLOR_MAP[note.color]?.badge || NOTE_COLOR_MAP.amber.badge}`}>
                      {note.format === 'pdf' ? `Trang ${note.page || 1}` : 'HTML'}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                    {parseHighlightNote(note.content) && (
                      <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-400/25 text-amber-800 dark:text-amber-200">
                        Highlight
                      </span>
                    )}
                    {stripHighlightMeta(note.content)}
                  </p>
                  <div className={`pt-1 flex items-center justify-between text-[10px] border-t ${theme.borderSubtle} ${theme.textMuted}`}>
                    <span>{formatShortDate(note.updatedAt)}</span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => jumpToNoteLocation(note)} className={`inline-flex items-center gap-0.5 font-medium hover:underline touch-manipulation ${theme.accentText}`}>
                        <MapPin className="w-3 h-3" />Tới chỗ này
                      </button>
                      <button type="button" onClick={() => setActiveNoteDraft({ ...note })} className="hover:opacity-100 opacity-75 touch-manipulation" title="Sửa">
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => deleteNoteById(note.id)} className="text-red-500 hover:opacity-100 opacity-75 touch-manipulation" title="Xóa">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      <div className={`p-3 border-t space-y-2 ${theme.borderSubtle}`}>
        <div className="flex items-center justify-between text-xs">
          <span className="truncate flex items-center gap-1.5"><User className="w-3.5 h-3.5 shrink-0" />{currentUser.name}</span>
          <button type="button" onClick={handleLogout} title="Đăng xuất" className="p-1.5 touch-manipulation"><LogOut className="w-4 h-4" /></button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {renderPrintOnlyWatermark()}
      <div className={`screen-only-app app-shell flex overflow-hidden ${theme.bgMain}`}>
        {protectionToast && (
          <div className="fixed top-4 right-4 left-4 sm:left-auto z-[70] max-w-sm rounded-xl border px-3.5 py-2.5 shadow-lg text-xs flex items-center gap-2 bg-[#2C2A29] text-[#FAF8F4] border-amber-500/60">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{protectionToast}</span>
          </div>
        )}

        {/* Cửa sổ tạo / sửa ghi chú trực tiếp */}
        {lookupReq && (
          <div
            style={lookupPos ? { left: lookupPos.x, top: lookupPos.y } : undefined}
            className={
              lookupPos
                ? 'fixed z-40 w-[calc(100vw-16px)] sm:w-[400px] pointer-events-none'
                : 'fixed inset-x-0 bottom-0 sm:inset-auto sm:right-5 sm:bottom-24 z-40 p-2.5 sm:p-0 pointer-events-none'
            }
          >
            <div
              ref={lookupCardRef}
              className={`pointer-events-auto w-full sm:w-[400px] max-h-[72dvh] overflow-y-auto ios-scroll rounded-2xl border shadow-2xl p-4 space-y-3 safe-bottom ${theme.bgSurface}`}
            >
              <div
                onPointerDown={handleLookupDragStart}
                onDoubleClick={() => setLookupPos(null)}
                title="Kéo để di chuyển khung tra từ (nhấp đúp để đặt lại vị trí)"
                className="flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none touch-none"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <GripHorizontal className="w-4 h-4 opacity-45 shrink-0" />
                  <Languages className="w-4 h-4 text-sky-600 shrink-0" />
                  <h3 className="text-sm font-semibold truncate">Tra từ Hán–Việt</h3>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setLookupAutoSpeak((v) => !v)}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 touch-manipulation transition ${lookupAutoSpeak
                        ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/35'
                        : `${theme.bgSidebar} opacity-75 hover:opacity-100`
                      }`}
                    title={lookupAutoSpeak ? 'Đang bật tự động phát âm khi tra từ (bấm để chuyển sang thủ công)' : 'Đang ở chế độ phát âm thủ công (bấm để bật tự động phát)'}
                  >
                    {lookupAutoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span>{lookupAutoSpeak ? 'Tự động' : 'Thủ công'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLookupReq(null)}
                    className="p-1.5 rounded-lg opacity-75 hover:opacity-100 touch-manipulation"
                    aria-label="Đóng tra từ"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={lookupQuery}
                  onChange={(e) => {
                    setLookupQuery(e.target.value);
                    setLookupTab('word');
                  }}
                  placeholder="Gõ chữ Hán hoặc cụm từ cần tra..."
                  className={`flex-1 px-3 py-2 rounded-lg border text-base sm:text-sm ${theme.bgInput}`}
                />
                {lookupReq.sentence && lookupReq.sentence !== lookupReq.word && (
                  <button
                    type="button"
                    onClick={() => setLookupTab((t) => (t === 'word' ? 'sentence' : 'word'))}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-medium shrink-0 touch-manipulation ${lookupTab === 'sentence' ? theme.accentBg : theme.bgSidebar
                      }`}
                  >
                    {lookupTab === 'sentence' ? 'Xem từ' : 'Dịch câu'}
                  </button>
                )}
              </div>

              {activeLookupText ? (
                <div className="space-y-2.5">
                  <div className={`rounded-xl border p-3 space-y-1.5 ${theme.bgSidebar}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span className="text-lg font-bold tracking-wide">{activeLookupText}</span>
                        <button
                          type="button"
                          onClick={() => speakChinese(activeLookupText)}
                          className={`p-1.5 rounded-lg border transition touch-manipulation ${lookupSpeaking
                              ? 'bg-sky-500 text-white border-sky-500 animate-pulse'
                              : `${theme.bgSurface} hover:border-sky-500/60 text-sky-600 dark:text-sky-300`
                            }`}
                          title="Nghe phát âm tiếng Trung (giọng Đài Loan)"
                          aria-label="Nghe phát âm"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      {(offlineLookup.exact?.pinyin || fetchedPinyin) && (
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                          {offlineLookup.exact?.pinyin || fetchedPinyin}
                        </span>
                      )}
                    </div>

                    {offlineLookup.exact ? (
                      <>
                        <p className="text-sm font-medium">{offlineLookup.exact.vi}</p>
                        {offlineLookup.exact.note && (
                          <p className={`text-[11px] ${theme.textMuted}`}>Ghi chú: {offlineLookup.exact.note}</p>
                        )}
                      </>
                    ) : onlineLoading ? (
                      <div className={`flex items-center gap-1.5 text-xs ${theme.textMuted}`}>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Đang tra nghĩa...</span>
                      </div>
                    ) : onlineTranslation ? (
                      <p className="text-sm font-medium">{onlineTranslation}</p>
                    ) : (
                      <p className={`text-xs ${theme.textMuted}`}>
                        Chưa tìm thấy nghĩa cho cụm từ này.
                      </p>
                    )}
                  </div>

                  {offlineLookup.breakdown.length > 0 && (!offlineLookup.exact || offlineLookup.breakdown.length > 1) && (
                    <div className="space-y-1.5">
                      <p className={`text-[11px] font-medium ${theme.textMuted}`}>Tách từ quen thuộc trong cụm/câu:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {offlineLookup.breakdown.map((item) => (
                          <button
                            key={item.zh}
                            type="button"
                            onClick={() => {
                              setLookupQuery(item.zh);
                              setLookupTab('word');
                            }}
                            className={`text-left px-2 py-1 rounded-lg border text-xs touch-manipulation ${theme.bgSurface} ${theme.bgSurfaceHover}`}
                          >
                            <span className="font-semibold">{item.zh}</span>{' '}
                            <span className="text-[11px] opacity-70">({item.pinyin})</span>:{' '}
                            <span>{item.vi}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {lookupReq.highlightRect && (
                        <div className="flex items-center gap-1 mr-1">
                          {(['amber', 'sky', 'emerald', 'rose'] as NoteColor[]).map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setHighlightColor(c)}
                              aria-label={`Màu highlight ${NOTE_COLOR_MAP[c].label}`}
                              className={`w-5 h-5 rounded-full border-2 transition touch-manipulation ${NOTE_COLOR_MAP[c].dot} ${highlightColor === c ? 'border-current scale-110' : 'border-transparent opacity-65'
                                }`}
                            />
                          ))}
                          <button
                            type="button"
                            disabled={highlightSaving}
                            onClick={saveLookupHighlight}
                            className="ml-1 px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-white disabled:opacity-60 touch-manipulation"
                          >
                            <Highlighter className="w-3.5 h-3.5" />
                            {highlightSaving ? 'Đang lưu...' : 'Tô highlight'}
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={saveLookupToNote}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 touch-manipulation ${theme.accentBg}`}
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        Ghi chú
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <p className={`text-xs ${theme.textMuted}`}>
                  Chạm trực tiếp vào bất kỳ chữ Hán nào trên sách HTML hoặc PDF chữ, hoặc gõ từ cần tra vào ô trên (dùng cho PDF scan).
                </p>
              )}
            </div>
          </div>
        )}

        {activeNoteDraft && (
          <div className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-4" onClick={() => setActiveNoteDraft(null)}>
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-2xl border p-5 shadow-xl space-y-3.5 ${theme.bgSurface}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold flex items-center gap-1.5">
                    <StickyNote className={`w-4 h-4 ${theme.accentText}`} />
                    {activeNoteDraft.id ? 'Chỉnh sửa ghi chú' : 'Thêm ghi chú mới'}
                  </h3>
                  <p className={`text-[11px] truncate ${theme.textMuted}`}>
                    {activeNoteDraft.volumeTitle} · {activeNoteDraft.bookTitle}
                    {activeNoteDraft.format === 'pdf' ? ` · Trang ${activeNoteDraft.page || 1}` : ' · Bản HTML'}
                  </p>
                </div>
                <button type="button" onClick={() => setActiveNoteDraft(null)} className="p-1.5 rounded-lg touch-manipulation"><X className="w-4 h-4" /></button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className={theme.textMuted}>Màu ghim:</span>
                {(['amber', 'sky', 'emerald', 'rose'] as NoteColor[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setActiveNoteDraft((d) => (d ? { ...d, color: c } : d))}
                    className={`w-6 h-6 rounded-full flex items-center justify-center border-2 transition touch-manipulation ${NOTE_COLOR_MAP[c].dot} ${activeNoteDraft.color === c ? 'border-current scale-110' : 'border-transparent opacity-70'}`}
                    title={NOTE_COLOR_MAP[c].label}
                  >
                    {activeNoteDraft.color === c && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                autoFocus
                placeholder="Nhập từ vựng, ngữ pháp hoặc ghi chú cá nhân của bạn..."
                value={stripHighlightMeta(activeNoteDraft.content)}
                onChange={(e) => {
                  const val = e.target.value;
                  setActiveNoteDraft((d) => {
                    if (!d) return d;
                    const hl = parseHighlightNote(d.content);
                    const hSuffix = hl?.hUnit === 'px' ? 'px' : '';
                    return { ...d, content: hl ? `${val}\n[hl:${hl.wPct},${hl.hVal}${hSuffix}]` : val };
                  });
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    saveNoteDraft();
                  }
                }}
                className={`w-full rounded-xl border p-3 text-base sm:text-sm leading-relaxed select-text ${theme.bgInput}`}
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                {activeNoteDraft.id ? (
                  <button
                    type="button"
                    onClick={() => deleteNoteById(activeNoteDraft.id!)}
                    className="px-3 py-2 rounded-lg border border-red-500/30 text-red-500 text-xs inline-flex items-center gap-1 touch-manipulation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />Xóa
                  </button>
                ) : (
                  <span className={`text-[11px] ${theme.textMuted}`}>Dữ liệu riêng của {currentUser.name}</span>
                )}
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setActiveNoteDraft(null)} className={`px-3 py-2 rounded-lg border text-xs touch-manipulation ${theme.bgSurface}`}>Hủy</button>
                  <button
                    type="button"
                    disabled={noteSaving || !activeNoteDraft.content.trim()}
                    onClick={saveNoteDraft}
                    className={`px-4 py-2 rounded-lg text-xs font-medium disabled:opacity-50 touch-manipulation ${theme.accentBg}`}
                  >
                    {noteSaving ? 'Đang lưu...' : 'Lưu ghi chú'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {sidebarOpen && <aside className={`hidden lg:flex w-[295px] shrink-0 border-r flex-col ${theme.bgSidebar}`}>{renderSidebar()}</aside>}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-black/45" onClick={() => setMobileDrawerOpen(false)} />
            <aside className={`relative z-50 w-[300px] max-w-[88vw] h-[100dvh] border-r flex-col flex ${theme.bgSidebar}`}>{renderSidebar()}</aside>
          </div>
        )}

        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <header className={`safe-top shrink-0 border-b px-2.5 sm:px-4 min-h-[3.25rem] py-1.5 flex items-center justify-between gap-1.5 sm:gap-2 ${theme.bgSurface}`}>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <button type="button" onClick={() => { setSidebarTab('toc'); setMobileDrawerOpen(true); }} className="lg:hidden p-2 -ml-1 rounded-lg touch-manipulation" aria-label="Mở mục lục">
                <PanelLeftOpen className="w-5 h-5" />
              </button>
              <button type="button" onClick={() => setSidebarOpen((o) => !o)} className="hidden lg:inline-flex p-1.5 rounded-lg touch-manipulation" aria-label="Ẩn/hiện mục lục">
                {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
              </button>
              <span className="text-xs sm:text-sm font-semibold truncate">
                {activeVolume.titleVi} · {activeBook?.bookType === 'sgk' ? 'SGK' : 'SBT'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {activeBook?.htmlPath && activeBook?.pdfPath && (
                <div className={`inline-flex p-0.5 rounded-lg border text-[11px] sm:text-xs ${theme.bgSidebar}`}>
                  <button type="button" onClick={() => setViewFormat('html')} className={`px-2 py-1 rounded touch-manipulation ${viewFormat === 'html' ? theme.bgSurface : theme.textMuted}`}>HTML</button>
                  <button type="button" onClick={() => setViewFormat('pdf')} className={`px-2 py-1 rounded touch-manipulation ${viewFormat === 'pdf' ? theme.bgSurface : theme.textMuted}`}>PDF</button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setSidebarTab('notes');
                  if (window.innerWidth < 1024) setMobileDrawerOpen(true);
                  else setSidebarOpen(true);
                }}
                className={`px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 touch-manipulation ${sidebarTab === 'notes' && sidebarOpen ? theme.accentSoft : theme.bgSurface}`}
                title="Mở Sổ tay ghi chú"
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sổ tay</span>
                {notes.length > 0 && <span className="font-mono text-[10px] opacity-80">({notes.length})</span>}
              </button>
              <button
                type="button"
                onClick={() => updateProgress((p) => ({ ...p, completedIds: p.completedIds.includes(activeBook.id) ? p.completedIds.filter((i) => i !== activeBook.id) : [...p.completedIds, activeBook.id] }))}
                className={`px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 touch-manipulation ${progress.completedIds.includes(activeBook.id) ? theme.accentSoft : theme.bgSurface}`}
                title={progress.completedIds.includes(activeBook.id) ? 'Đã học' : 'Đánh dấu đã học'}
              >
                <Check className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{progress.completedIds.includes(activeBook.id) ? 'Đã học' : 'Đánh dấu'}</span>
              </button>
              <button type="button" onClick={() => setDarkMode((d) => !d)} className={`p-2 rounded-lg border touch-manipulation ${theme.bgSurface}`} aria-label="Đổi giao diện sáng/tối">
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </header>

          <main
            ref={readerMainRef}
            onContextMenu={(e) => {
              const tag = (e.target as HTMLElement)?.tagName;
              if (tag === 'INPUT' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'TEXTAREA') return;
              e.preventDefault();
              showBlockedNotice('general');
            }}
            className={`flex-1 min-h-0 protected-content transition ${viewFormat === 'html' && activeBook?.htmlPath
                ? 'flex flex-col overflow-hidden p-0'
                : 'overflow-y-auto ios-scroll p-2.5 sm:p-6'
              }`}
          >
            {viewFormat === 'html' && activeBook?.htmlPath ? (
              <div className="flex-1 flex flex-col w-full h-full min-h-0">
                <div className={`shrink-0 z-10 px-3 sm:px-5 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 ${theme.bgSidebar}`}>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setNoteMode((m) => !m)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 touch-manipulation ${noteMode ? 'bg-amber-500 text-white border-amber-600' : theme.bgSurface}`}
                    >
                      <StickyNote className="w-3.5 h-3.5" />
                      <span>{noteMode ? 'Đang ghim: chạm vào trang' : 'Ghi chú'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={openManualLookup}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 touch-manipulation ${theme.bgSurface}`}
                      title="Tra từ Hán–Việt nhanh (hoặc chạm trực tiếp vào chữ Hán trên trang)"
                    >
                      <Languages className="w-3.5 h-3.5" />
                      <span>Tra từ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          htmlIframeRef.current?.contentWindow?.postMessage({ type: 'DUONGDAI_TOGGLE_BOOKMARK_CURRENT' }, '*');
                        } catch { }
                      }}
                      className={`p-1.5 rounded-lg border inline-flex items-center justify-center touch-manipulation ${currentBookmarkedPage
                          ? 'bg-amber-500/15 text-amber-500 border-amber-500/40'
                          : theme.bgSurface
                        }`}
                      aria-label="Gấp trang đang xem"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${currentBookmarkedPage ? 'fill-current' : ''}`} />
                    </button>
                    {currentBookmarkedPage && (
                      <button
                        type="button"
                        onClick={jumpToBookmarkedPage}
                        className="px-2 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/40 hover:bg-amber-500/25 touch-manipulation"
                        aria-label={`Đi tới trang ${currentBookmarkedPage}`}
                      >
                        <span>Tr. {currentBookmarkedPage}</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 sm:gap-1.5 text-xs shrink-0">
                    <button type="button" onClick={() => setPdfZoom((z) => Math.max(50, z - 10))} className={`p-1.5 sm:p-1 border rounded touch-manipulation ${theme.bgSurface}`} aria-label="Thu nhỏ"><ZoomOut className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => setPdfZoom(100)} className="font-mono px-1 hover:underline touch-manipulation" title="Đặt lại 100%">{pdfZoom}%</button>
                    <button type="button" onClick={() => setPdfZoom((z) => Math.min(250, z + 10))} className={`p-1.5 sm:p-1 border rounded touch-manipulation ${theme.bgSurface}`} aria-label="Phóng to"><ZoomIn className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
                <ProtectedHtmlViewer
                  htmlPath={activeBook.htmlPath}
                  title={activeBook.titleVi}
                  iframeRef={htmlIframeRef}
                  onLoad={handleHtmlIframeLoad}
                  zoom={pdfZoom}
                  darkMode={darkMode}
                  htmlNotes={currentBookHtmlNotes}
                  noteMode={noteMode}
                  scrollTargetPage={htmlScrollPage}
                  scrollTargetPct={htmlScrollPct}
                  scrollSignal={htmlScrollSignal}
                  activeHighlight={lookupReq?.format === 'html' ? (lookupReq.highlightRect || null) : null}
                  activeHighlightColor={highlightColor}
                  bookmarkedPage={currentBookmarkedPage}
                  onBlocked={showBlockedNotice}
                />
              </div>
            ) : (
              <div className="max-w-5xl mx-auto space-y-3 sm:space-y-4">
                {activeBook?.pdfPath ? (
                  <>
                    <div className={`sticky top-0 z-10 px-2.5 py-2 sm:p-2.5 rounded-xl border shadow-sm flex flex-wrap items-center justify-between gap-2 ${theme.bgSurface}`}>
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setNoteMode((m) => !m)}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 shrink-0 touch-manipulation ${noteMode ? 'bg-amber-500 text-white border-amber-600' : theme.bgSidebar}`}
                        >
                          <StickyNote className="w-3.5 h-3.5" />
                          <span>{noteMode ? 'Chạm vào trang PDF' : 'Ghi chú'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={openManualLookup}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 shrink-0 touch-manipulation ${theme.bgSidebar}`}
                          title="Tra từ Hán–Việt nhanh (chạm vào chữ trên PDF chữ hoặc gõ tay với PDF scan)"
                        >
                          <Languages className="w-3.5 h-3.5" />
                          <span>Tra từ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePageBookmark(pdfPage)}
                          className={`p-1.5 rounded-lg border inline-flex items-center justify-center shrink-0 touch-manipulation ${currentBookmarkedPage === pdfPage
                              ? 'bg-amber-500 text-white border-amber-600'
                              : theme.bgSidebar
                            }`}
                          aria-label={currentBookmarkedPage === pdfPage ? 'Bỏ gấp trang' : 'Gấp trang'}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${currentBookmarkedPage === pdfPage ? 'fill-current' : ''}`} />
                        </button>
                        {currentBookmarkedPage && currentBookmarkedPage !== pdfPage && (
                          <button
                            type="button"
                            onClick={jumpToBookmarkedPage}
                            className="px-2 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 shrink-0 bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/40 hover:bg-amber-500/25 touch-manipulation"
                            aria-label={`Đi tới trang ${currentBookmarkedPage}`}
                          >
                            <span>Tr. {currentBookmarkedPage}</span>
                          </button>
                        )}
                        <span className="hidden md:flex text-xs font-medium items-center gap-1.5 truncate max-w-[180px]">
                          <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                          {activeBook.titleVi}
                        </span>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 text-xs">
                        <div className="flex items-center gap-1">
                          <button type="button" disabled={pdfPage <= 1} onClick={() => { const n = Math.max(1, pdfPage - 1); setPdfPage(n); setPageInput(String(n)); setJumpTarget(n); setJumpSignal((s) => s + 1); }} className="p-1.5 sm:p-1 border rounded disabled:opacity-30 touch-manipulation"><ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" /></button>
                          <form onSubmit={(e) => { e.preventDefault(); const n = Math.max(1, Math.min(pdfNumPages, Number(pageInput) || 1)); setPdfPage(n); setPageInput(String(n)); setJumpTarget(n); setJumpSignal((s) => s + 1); }} className="inline-flex items-center gap-1">
                            <span className="hidden sm:inline">Trang</span>
                            <input type="text" inputMode="numeric" value={pageInput} onChange={(e) => setPageInput(e.target.value)} className={`w-12 text-center px-1 py-0.5 rounded border text-xs font-mono ${theme.bgInput}`} />
                            <span className="whitespace-nowrap">/ {pdfNumPages}</span>
                          </form>
                          <button type="button" disabled={pdfPage >= pdfNumPages} onClick={() => { const n = Math.min(pdfNumPages, pdfPage + 1); setPdfPage(n); setPageInput(String(n)); setJumpTarget(n); setJumpSignal((s) => s + 1); }} className="p-1.5 sm:p-1 border rounded disabled:opacity-30 touch-manipulation"><ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" /></button>
                        </div>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => setPdfZoom((z) => Math.max(50, z - 10))} className="p-1.5 sm:p-1 border rounded touch-manipulation" aria-label="Thu nhỏ"><ZoomOut className="w-4 h-4 sm:w-3.5 sm:h-3.5" /></button>
                          <button type="button" onClick={() => setPdfZoom(100)} className="font-mono px-1 hover:underline touch-manipulation" title="Đặt lại 100%">{pdfZoom}%</button>
                          <button type="button" onClick={() => setPdfZoom((z) => Math.min(250, z + 10))} className="p-1.5 sm:p-1 border rounded touch-manipulation" aria-label="Phóng to"><ZoomIn className="w-4 h-4 sm:w-3.5 sm:h-3.5" /></button>
                        </div>
                      </div>
                    </div>
                    <StaticPdfViewer
                      pdfPath={activeBook.pdfPath}
                      zoom={pdfZoom}
                      darkMode={darkMode}
                      bookNotes={currentBookPdfNotes}
                      noteMode={noteMode}
                      onAddNoteAt={(page, xPct, yPct) => {
                        if (!activeBook || !activeVolume) return;
                        setActiveNoteDraft({
                          bookId: activeBook.id,
                          bookTitle: activeBook.bookType === 'sgk' ? 'Sách giáo khoa' : 'Sách bài tập',
                          volumeTitle: activeVolume.titleVi,
                          format: 'pdf',
                          page,
                          xPct,
                          yPct,
                          color: 'amber',
                          content: '',
                        });
                      }}
                      onOpenNote={(note) => setActiveNoteDraft({ ...note })}
                      onLookupWord={handleLookupWord}
                      activeLookupPage={lookupReq?.format === 'pdf' ? lookupReq.page : undefined}
                      activeHighlight={lookupReq?.format === 'pdf' ? (lookupReq.highlightRect || null) : null}
                      activeHighlightColor={highlightColor}
                      bookmarkedPage={currentBookmarkedPage}
                      onToggleBookmark={togglePageBookmark}
                      onBlocked={showBlockedNotice}
                      onNumPages={setPdfNumPages}
                      onPageChange={(p) => {
                        setPdfPage(p);
                        setPageInput(String(p));
                        updateProgress((prev) => ({
                          ...prev,
                          pdfPages: { ...prev.pdfPages, [activeBook.id]: p },
                        }));
                      }}
                      jumpToPage={jumpTarget}
                      jumpSignal={jumpSignal}
                    />
                  </>
                ) : null}
              </div>
            )}
          </main>

          {activeBook && activeBook.audioTracks.length > 0 && (
            <AudioPlayerBar
              bookId={activeBook.id}
              tracks={activeBook.audioTracks}
              theme={theme}
              onBlocked={showBlockedNotice}
            />
          )}
        </div>
      </div>
    </>
  );
}
