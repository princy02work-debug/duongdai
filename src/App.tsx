import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  BookOpen, FileText, Headphones, Search, CheckCircle2, Circle,
  ChevronRight, ChevronDown, PanelLeftClose, PanelLeftOpen,
  Sun, Moon, LogOut, User, Play, Pause, RotateCcw, RotateCw,
  Repeat, ChevronUp, ZoomIn, ZoomOut, ChevronLeft, X, BookMarked,
  Check, Volume2, SkipBack, SkipForward, ShieldAlert, EyeOff,
  StickyNote, Trash2, Plus, MapPin, Edit3,
  Languages, BookmarkPlus, ExternalLink, Loader2, Highlighter,
} from 'lucide-react';
import { loadCurriculum, BookItem } from './data/loadCurriculum';
import {
  hasChineseChar,
  extractWordAndSentence,
  lookupOfflineDict,
  translateFreeOnline,
  DictEntry,
} from './data/zhViDict';
import { supabase, isSupabaseConfigured } from './lib/supabase';

const CURRICULUM_DATA = loadCurriculum();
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
  } catch {}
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

interface ParsedShadowHtml {
  scopedCss: string;
  fontFaceCss: string;
  externalStylesheets: string[];
  bodyHtml: string;
}

function resolveRelativeUrl(rawUrl: string, baseUrl: string): string {
  const trimmed = rawUrl.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('javascript:')
  ) {
    return rawUrl;
  }
  try {
    return new URL(trimmed, baseUrl).href;
  } catch {
    return rawUrl;
  }
}

function rewriteCssUrls(css: string, baseUrl: string): string {
  return css.replace(/url\((['"]?)([^'")]+)\1\)/gi, (_m, quote, urlVal) => {
    const resolved = resolveRelativeUrl(urlVal, baseUrl);
    return `url(${quote || '"'}${resolved}${quote || '"'})`;
  });
}

function parseStaticHtmlForShadow(rawHtml: string, sourceUrl: string): ParsedShadowHtml {
  const baseUrl = new URL(sourceUrl, window.location.href).href;
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  // Remove all scripts for safe static rendering
  doc.querySelectorAll('script, noscript').forEach((el) => el.remove());

  // Collect external stylesheets
  const externalStylesheets: string[] = [];
  doc.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
    const href = link.getAttribute('href');
    if (href) externalStylesheets.push(resolveRelativeUrl(href, baseUrl));
  });

  // Collect inline styles & extract @font-face for Safari compatibility
  const fontFaceBlocks: string[] = [];
  const cssParts: string[] = [];
  doc.querySelectorAll('style').forEach((styleEl) => {
    let cssText = rewriteCssUrls(styleEl.textContent || '', baseUrl);
    cssText = cssText.replace(/@font-face\s*\{[\s\S]*?\}/gi, (match) => {
      fontFaceBlocks.push(match);
      return '';
    });
    // Scope html/body selectors to Shadow DOM container
    cssText = cssText
      .replace(/(^|[},\s])html(?=[\s,{:.[#])/gi, '$1:host')
      .replace(/(^|[},\s])body(?=[\s,{:.[#])/gi, '$1.dd-book-root');
    cssParts.push(cssText);
    styleEl.remove();
  });

  // Rewrite relative asset URLs & strip inline event handlers
  doc.body.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === 'src' || name === 'href' || name === 'poster') {
        el.setAttribute(attr.name, resolveRelativeUrl(attr.value, baseUrl));
      } else if (name === 'style' && attr.value.includes('url(')) {
        el.setAttribute(attr.name, rewriteCssUrls(attr.value, baseUrl));
      }
    }
  });

  return {
    scopedCss: cssParts.join('\n'),
    fontFaceCss: fontFaceBlocks.join('\n'),
    externalStylesheets,
    bodyHtml: doc.body ? doc.body.innerHTML : rawHtml,
  };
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

function LazyPdfPage({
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
      { rootMargin: isCompact ? '500px 0px' : '1100px 0px' }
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
    if (!shouldRender || !pdfDoc || !canvasRef.current) return;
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
        .catch(() => {});
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (renderTask?.cancel) {
        try { renderTask.cancel(); } catch {}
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
          className={`rounded shadow-sm flex items-center justify-center text-xs opacity-50 ${
            darkMode ? 'bg-[#2C2B28]' : 'bg-white'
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
}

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
        if (!res.ok) throw new Error('Không thể tải tài liệu PDF. Vui lòng kiểm tra lại kết nối hoặc cấu hình lưu trữ.');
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
        setErrorMsg(err.message || 'Không thể mở tài liệu PDF.');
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
      {loading && <div className="py-12 text-xs opacity-75">Đang tải tài liệu PDF...</div>}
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
            onVisible={onPageChange}
            onBlocked={onBlocked}
          />
        );
      })}
    </div>
  );
}

const ProtectedHtmlViewer = React.memo(function ProtectedHtmlViewer({
  htmlPath,
  zoom,
  darkMode,
  htmlNotes,
  noteMode,
  scrollContainerRef,
  scrollTargetPct,
  scrollSignal,
  onAddNote,
  onOpenNote,
  onLookupWord,
  activeHighlight,
  activeHighlightColor,
  onBlocked,
}: {
  htmlPath: string;
  zoom: number;
  darkMode: boolean;
  htmlNotes: UserNote[];
  noteMode: boolean;
  scrollContainerRef: React.RefObject<HTMLElement | null>;
  scrollTargetPct: number | null;
  scrollSignal: number;
  onAddNote: (xPct: number, yPct: number) => void;
  onOpenNote: (note: UserNote) => void;
  onLookupWord: (req: LookupRequest) => void;
  activeHighlight: HighlightRect | null;
  activeHighlightColor: NoteColor;
  onBlocked: (reason?: string) => void;
}) {
  const [parsed, setParsed] = useState<ParsedShadowHtml | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const outerBoxRef = useRef<HTMLDivElement | null>(null);
  const shadowHostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    setParsed(null);
    setNaturalSize({ width: 0, height: 0 });

    fetch(htmlPath)
      .then((res) => {
        if (!res.ok) throw new Error('Không thể tải tài liệu HTML. Vui lòng kiểm tra lại kết nối hoặc cấu hình CORS.');
        return res.text();
      })
      .then((html) => {
        if (cancelled) return;
        setParsed(parseStaticHtmlForShadow(html, htmlPath));
        setLoading(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setErrorMsg(err.message || 'Không thể mở tài liệu HTML.');
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [htmlPath]);

  // Inject @font-face into document.head so Safari loads custom fonts inside Shadow DOM
  useEffect(() => {
    if (!parsed?.fontFaceCss) return;
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-dd-shadow-fonts', 'true');
    styleEl.textContent = parsed.fontFaceCss;
    document.head.appendChild(styleEl);
    return () => {
      styleEl.remove();
    };
  }, [parsed?.fontFaceCss]);

  // Mount static HTML inside Shadow DOM for full CSS isolation + content-visibility performance
  useEffect(() => {
    const host = shadowHostRef.current;
    if (!host || !parsed) return;

    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '';

    parsed.externalStylesheets.forEach((href) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      shadow.appendChild(link);
    });

    const baseStyle = document.createElement('style');
    baseStyle.textContent = `
      :host {
        display: block;
        width: 100%;
        -webkit-text-size-adjust: 100%;
        -webkit-user-select: none !important;
        -moz-user-select: none !important;
        user-select: none !important;
        -webkit-touch-callout: none !important;
      }
      .dd-book-root {
        position: relative;
        width: 100%;
        box-sizing: border-box;
      }
      .dd-book-root > section,
      .dd-book-root > article,
      .dd-book-root > div,
      .dd-book-root > .page,
      .dd-book-root > .sheet {
        content-visibility: auto;
        contain-intrinsic-size: auto 900px;
      }
      img, svg, canvas {
        max-width: 100%;
        height: auto;
        -webkit-user-drag: none !important;
        pointer-events: none;
      }
    `;
    shadow.appendChild(baseStyle);

    if (parsed.scopedCss) {
      const bookStyle = document.createElement('style');
      bookStyle.textContent = parsed.scopedCss;
      shadow.appendChild(bookStyle);
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'dd-book-root';
    wrapper.innerHTML = parsed.bodyHtml;
    shadow.appendChild(wrapper);

    let rafId = 0;
    const measure = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const w = Math.max(wrapper.scrollWidth, host.clientWidth, 320);
        const h = Math.max(wrapper.scrollHeight, wrapper.offsetHeight, 400);
        setNaturalSize((prev) =>
          Math.abs(prev.width - w) > 1 || Math.abs(prev.height - h) > 2 ? { width: w, height: h } : prev
        );
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrapper);

    const imgs = Array.from(wrapper.querySelectorAll('img'));
    imgs.forEach((img) => {
      if (!img.complete) img.addEventListener('load', measure, { once: true });
    });

    const onCopy = (e: Event) => { e.preventDefault(); onBlocked('general'); };
    const onDrag = (e: Event) => { e.preventDefault(); };
    shadow.addEventListener('copy', onCopy, true);
    shadow.addEventListener('cut', onCopy, true);
    shadow.addEventListener('dragstart', onDrag, true);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      shadow.removeEventListener('copy', onCopy, true);
      shadow.removeEventListener('cut', onCopy, true);
      shadow.removeEventListener('dragstart', onDrag, true);
    };
  }, [parsed, onBlocked]);

  const scale = zoom / 100;

  // Scroll smoothly to target note percentage inside main reader container
  useEffect(() => {
    if (scrollSignal === 0 || scrollTargetPct === null || loading || !naturalSize.height) return;
    const container = scrollContainerRef.current;
    const stage = stageRef.current;
    if (!container || !stage) return;

    const t = window.setTimeout(() => {
      const containerRect = container.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      const stageTopInScroll = stageRect.top - containerRect.top + container.scrollTop;
      const targetY = Math.max(
        0,
        stageTopInScroll + (scrollTargetPct / 100) * (naturalSize.height * scale) - container.clientHeight * 0.35
      );
      container.scrollTo({ top: targetY, behavior: 'smooth' });
    }, 180);

    return () => window.clearTimeout(t);
  }, [scrollTargetPct, scrollSignal, loading, naturalSize.height, scale, scrollContainerRef]);

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Number(Math.max(3, Math.min(97, ((e.clientX - rect.left) / rect.width) * 100)).toFixed(2));
    const yPct = Number(Math.max(1, Math.min(99, ((e.clientY - rect.top) / rect.height) * 100)).toFixed(2));

    if (noteMode) {
      onAddNote(xPct, yPct);
      return;
    }

    // Normal reading mode: pinpoint exact tapped Chinese character inside Shadow DOM (works on Safari iOS/macOS & Chrome at any zoom)
    const path = (e.nativeEvent as any).composedPath?.() as Node[] | undefined;
    const hitEl = path?.find(
      (n): n is HTMLElement =>
        Boolean(n) &&
        n.nodeType === Node.ELEMENT_NODE &&
        n !== shadowHostRef.current &&
        hasChineseChar(n.textContent || '')
    );
    if (!hitEl) return;

    const clickX = e.clientX;
    const clickY = e.clientY;
    const range = document.createRange();
    const walker = document.createTreeWalker(hitEl, NodeFilter.SHOW_TEXT);

    let bestNode: Text | null = null;
    let bestOffset = -1;
    let bestDist = Infinity;

    let current: Node | null;
    while ((current = walker.nextNode())) {
      const tNode = current as Text;
      const txt = tNode.textContent || '';
      if (!hasChineseChar(txt)) continue;

      range.selectNodeContents(tNode);
      const nodeRect = range.getBoundingClientRect();
      if (
        clickX < nodeRect.left - 12 ||
        clickX > nodeRect.right + 12 ||
        clickY < nodeRect.top - 12 ||
        clickY > nodeRect.bottom + 12
      ) {
        continue;
      }

      for (let i = 0; i < txt.length; i++) {
        if (!hasChineseChar(txt[i])) continue;
        range.setStart(tNode, i);
        range.setEnd(tNode, i + 1);
        const r = range.getBoundingClientRect();
        if (!r.width && !r.height) continue;

        if (clickX >= r.left - 4 && clickX <= r.right + 4 && clickY >= r.top - 4 && clickY <= r.bottom + 4) {
          bestNode = tNode;
          bestOffset = i;
          bestDist = 0;
          break;
        }
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dist = Math.hypot(clickX - cx, clickY - cy);
        if (dist < bestDist && dist < Math.max(24, r.height * 1.4)) {
          bestDist = dist;
          bestNode = tNode;
          bestOffset = i;
        }
      }
      if (bestDist === 0) break;
    }

    if (!bestNode || bestOffset < 0) return;

    const blockEl = bestNode.parentElement?.closest('p, li, td, th, h1, h2, h3, h4, blockquote, div') || bestNode.parentElement;
    const fullText = blockEl?.textContent || bestNode.textContent || '';
    const nodeText = bestNode.textContent || '';
    const idxInBlock = fullText.indexOf(nodeText);
    const totalOffset = idxInBlock >= 0 ? idxInBlock + bestOffset : bestOffset;
    const extracted = extractWordAndSentence(fullText, totalOffset);
    if (extracted) {
      let highlightRect: HighlightRect | undefined;
      try {
        const wLen = Math.max(1, extracted.word.length);
        let wStart = bestOffset;
        const localSearchStart = Math.max(0, bestOffset - wLen + 1);
        const foundIdx = nodeText.indexOf(extracted.word, localSearchStart);
        if (foundIdx >= 0 && foundIdx <= bestOffset) {
          wStart = foundIdx;
        }
        const wEnd = Math.min(nodeText.length, wStart + wLen);
        range.setStart(bestNode, wStart);
        range.setEnd(bestNode, wEnd);
        const wRect = range.getBoundingClientRect();
        if (wRect.width > 0 && wRect.height > 0) {
          const unscaledHeightPx = Math.max(14, Math.min(64, Math.round(wRect.height / Math.max(0.1, scale))));
          highlightRect = {
            leftPct: Number(Math.max(0, Math.min(98, ((wRect.left - rect.left) / rect.width) * 100)).toFixed(3)),
            topPct: Number(Math.max(0, Math.min(99.99, ((wRect.top - rect.top) / rect.height) * 100)).toFixed(4)),
            widthPct: Number(Math.max(0.6, Math.min(100, (wRect.width / rect.width) * 100)).toFixed(3)),
            heightPct: Number(((wRect.height / rect.height) * 100).toFixed(4)),
            heightPx: unscaledHeightPx,
          };
        }
      } catch {}

      onLookupWord({
        word: extracted.word,
        sentence: extracted.sentence,
        format: 'html',
        xPct: highlightRect ? highlightRect.leftPct : xPct,
        yPct: highlightRect ? highlightRect.topPct : yPct,
        highlightRect,
      });
    }
  };

  if (errorMsg) {
    return (
      <div className={`p-6 sm:p-8 rounded-xl border text-center text-sm space-y-2 ${darkMode ? 'bg-[#252422] border-[#353330]' : 'bg-white border-[#E6DFD3]'}`}>
        <p className="font-medium text-amber-600 dark:text-amber-400">{errorMsg}</p>
      </div>
    );
  }

  const scaledWidth = naturalSize.width > 0 ? Math.round(naturalSize.width * scale) : undefined;
  const scaledHeight = naturalSize.height > 0 ? Math.round(naturalSize.height * scale) : undefined;

  return (
    <div
      ref={outerBoxRef}
      className={`relative protected-content rounded-xl overflow-x-auto ios-scroll py-1 ${darkMode ? 'bg-[#262522]' : 'bg-[#F0ECE2]/60'}`}
      onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
    >
      {loading ? (
        <div className={`h-[62dvh] sm:h-[74dvh] flex items-center justify-center text-xs ${darkMode ? 'bg-[#262522] text-[#A8A298]' : 'bg-[#F0ECE2] text-[#6E685F]'}`}>
          Đang tải tài liệu HTML...
        </div>
      ) : (
        <div
          className="relative mx-auto"
          style={{
            width: scaledWidth ? `${scaledWidth}px` : '100%',
            height: scaledHeight ? `${scaledHeight}px` : 'auto',
            minHeight: '60dvh',
          }}
        >
          <div
            ref={stageRef}
            onClick={handleStageClick}
            className={`relative origin-top-left ${noteMode ? 'cursor-crosshair' : ''}`}
            style={{
              width: naturalSize.width > 0 ? `${naturalSize.width}px` : '100%',
              transform: scale === 1 ? 'none' : `scale(${scale})`,
              willChange: 'transform',
            }}
          >
            <div ref={shadowHostRef} className="w-full" />
            {activeHighlight && (
              <div
                style={{
                  left: `${activeHighlight.leftPct}%`,
                  top: `${activeHighlight.topPct}%`,
                  width: `${activeHighlight.widthPct}%`,
                  height: activeHighlight.heightPx ? `${activeHighlight.heightPx}px` : `${activeHighlight.heightPct}%`,
                  maxHeight: '64px',
                }}
                className={`absolute z-[9] rounded-[3px] pointer-events-none transition-all ${NOTE_COLOR_MAP[activeHighlightColor]?.hl || NOTE_COLOR_MAP.amber.hl}`}
              />
            )}
            {htmlNotes.map((note, idx) => {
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
                      height: hl.hUnit === 'px' ? `${hl.hVal}px` : `${hl.hVal}%`,
                      maxHeight: '48px',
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
        </div>
      )}
    </div>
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

  const [activeBookId, setActiveBookId] = useState<string>(allBooks[0]?.id || '');
  const [viewFormat, setViewFormat] = useState<'html' | 'pdf'>('html');
  const [pdfZoom, setPdfZoom] = useState(100);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfNumPages, setPdfNumPages] = useState(1);
  const [jumpTarget, setJumpTarget] = useState(1);
  const [jumpSignal, setJumpSignal] = useState(0);
  const [htmlScrollPct, setHtmlScrollPct] = useState<number | null>(null);
  const [htmlScrollSignal, setHtmlScrollSignal] = useState(0);
  const [pageInput, setPageInput] = useState('1');
  const [protectionToast, setProtectionToast] = useState('');
  const [privacyShield, setPrivacyShield] = useState<{ active: boolean; message: string }>({
    active: false,
    message: '',
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const readerMainRef = useRef<HTMLElement | null>(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const zoomRef = useRef<number>(100);
  const toastTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);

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

  const activeBook = useMemo(() => allBooks.find((b) => b.id === activeBookId) || allBooks[0], [allBooks, activeBookId]);
  const activeVolume = useMemo(() => CURRICULUM_DATA.find((v) => v.id === activeBook?.volumeId) || CURRICULUM_DATA[0], [activeBook]);

  const showBlockedNotice = useCallback((reason: string = 'general') => {
    const msg =
      reason === 'screenshot'
        ? 'Cảnh báo bản quyền: Nghiêm cấm chụp ảnh hoặc quay màn hình giáo trình!'
        : reason === 'print'
        ? 'Cảnh báo bản quyền: Không được phép in ấn hoặc xuất PDF tài liệu này!'
        : 'Tài liệu chỉ dùng để học trực tuyến — cấm tải xuống, in ấn hoặc chụp màn hình.';
    setProtectionToast(msg);
    if (reason === 'screenshot' || reason === 'print') {
      setPrivacyShield({
        active: true,
        message:
          reason === 'print'
            ? 'Thao tác in ấn đã bị chặn để bảo vệ bản quyền tài liệu.'
            : 'Phát hiện thao tác chụp ảnh màn hình! Nội dung giáo trình đã được tạm ẩn để bảo vệ bản quyền.',
      });
      if (reason === 'screenshot') {
        try { navigator.clipboard?.writeText(''); } catch {}
      }
    }
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setProtectionToast(''), 3600);
  }, []);

  // Refs to access latest book/notes inside iframe postMessage listener
  const latestStateRef = useRef({ activeBook, activeVolume, notes });
  useEffect(() => {
    latestStateRef.current = { activeBook, activeVolume, notes };
  }, [activeBook, activeVolume, notes]);

  // Global anti-screenshot, anti-print, anti-save, anti-devtools & iframe note messages
  useEffect(() => {
    const originalPrint = window.print;
    window.print = () => {
      showBlockedNotice('print');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = (e.key || '').toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const isScreenshotShortcut =
        e.key === 'PrintScreen' ||
        (e.metaKey && e.shiftKey && (k === '3' || k === '4' || k === '5' || k === 's'));

      if (isScreenshotShortcut) {
        e.preventDefault();
        e.stopPropagation();
        showBlockedNotice('screenshot');
        return;
      }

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

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        e.preventDefault();
        showBlockedNotice('screenshot');
      }
    };

    const onBeforePrint = (e: Event) => {
      e.preventDefault();
      showBlockedNotice('print');
    };

    const onVisibilityChange = () => {
      if (document.hidden && currentUser) {
        setPrivacyShield({
          active: true,
          message: 'Nội dung giáo trình đã tự động ẩn khi rời màn hình để hạn chế chụp/ghi màn hình.',
        });
      }
    };

    const onWindowBlur = () => {
      if (!currentUser) return;
      setPrivacyShield({
        active: true,
        message: 'Nội dung đã tạm ẩn khi mở ứng dụng khác hoặc công cụ chụp màn hình.',
      });
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('beforeprint', onBeforePrint, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      window.print = originalPrint;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('beforeprint', onBeforePrint, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [showBlockedNotice, currentUser]);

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

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setCurrentUser(data.session?.user ? mapUser(data.session.user) : null);
      setAuthChecking(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setCurrentUser(session?.user ? mapUser(session.user) : null);
      setAuthChecking(false);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const audioGroups = useMemo(() => {
    const groups: string[] = [];
    for (const t of activeBook?.audioTracks || []) {
      if (t.group && !groups.includes(t.group)) groups.push(t.group);
    }
    return groups;
  }, [activeBook]);
  const visibleTracks = useMemo(() => {
    const all = activeBook?.audioTracks || [];
    return selectedAudioGroup === 'ALL' ? all : all.filter((t) => t.group === selectedAudioGroup);
  }, [activeBook, selectedAudioGroup]);
  const currentTrack = visibleTracks[trackIndex] || visibleTracks[0] || null;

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
      if (saved.lastBookId && allBooks.some((b) => b.id === saved.lastBookId)) {
        const target = allBooks.find((b) => b.id === saved.lastBookId)!;
        setActiveBookId(target.id);
        setViewFormat(target.htmlPath ? (saved.lastViewFormat === 'pdf' && target.pdfPath ? 'pdf' : 'html') : 'pdf');
        const p = saved.pdfPages[target.id] || 1;
        setPdfPage(p);
        setPageInput(String(p));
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
              .then(() => {});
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
      } else if (targetFmt === 'html' && typeof note.yPct === 'number') {
        setHtmlScrollPct(note.yPct);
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
    if (!target) return () => {};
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

  const handleHtmlAddNote = useCallback((xPct: number, yPct: number) => {
    const { activeBook: b, activeVolume: v } = latestStateRef.current;
    if (!b || !v) return;
    setActiveNoteDraft({
      bookId: b.id,
      bookTitle: b.bookType === 'sgk' ? 'Sách giáo khoa' : 'Sách bài tập',
      volumeTitle: v.titleVi,
      format: 'html',
      xPct,
      yPct,
      color: 'amber',
      content: '',
    });
  }, []);

  const handleHtmlOpenNote = useCallback((note: UserNote) => {
    setActiveNoteDraft({ ...note });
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
      return;
    }
    // Skip online fetch if exact offline dictionary hit exists in word mode
    if (lookupTab === 'word' && offlineLookup.exact) {
      setOnlineTranslation(null);
      setOnlineLoading(false);
      return;
    }
    let cancelled = false;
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
      parts.push(target);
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
        parts.push(target);
        if (onlineTranslation) parts.push(`→ ${onlineTranslation}`);
      }
      const hlRect = lookupReq.highlightRect;
      const hToken = hlRect.heightPx ? `${hlRect.heightPx}px` : `${hlRect.heightPct}`;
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

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.loop = isLooping;
    }
  }, [playbackRate, isLooping, currentTrack?.audioPath]);

  const selectBook = (book: BookItem) => {
    const nextFmt: 'html' | 'pdf' = book.htmlPath ? 'html' : 'pdf';
    setActiveBookId(book.id);
    setViewFormat(nextFmt);
    setSelectedAudioGroup('ALL');
    setTrackIndex(0);
    setIsPlaying(false);
    setCurrentTime(0);
    setAudioError('');
    const savedPage = progress.pdfPages[book.id] || 1;
    setPdfPage(savedPage);
    setPageInput(String(savedPage));
    setPdfNumPages(1);
    setMobileDrawerOpen(false);
    updateProgress((p) => ({ ...p, lastBookId: book.id, lastViewFormat: nextFmt }));
  };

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
    setPrivacyShield({ active: false, message: '' });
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
  const totalPct = allBooks.length ? Math.round((progress.completedIds.length / allBooks.length) * 100) : 0;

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
            <div className="text-[11px] flex justify-between"><span className={theme.textMuted}>Tiến độ</span><span>{progress.completedIds.length}/{allBooks.length} ({totalPct}%)</span></div>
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
                              {book.audioTracks.length > 0 && (
                                <div className="flex gap-1 mt-0.5">
                                  <span className={`text-[10px] inline-flex items-center gap-0.5 ${theme.textMuted}`}><Headphones className="w-2.5 h-2.5" />{book.audioTracks.length}</span>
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
        <div className="fixed inset-x-0 bottom-0 sm:inset-auto sm:right-5 sm:bottom-24 z-40 p-2.5 sm:p-0 pointer-events-none">
          <div className={`pointer-events-auto w-full sm:w-[400px] max-h-[72dvh] overflow-y-auto ios-scroll rounded-2xl border shadow-2xl p-4 space-y-3 safe-bottom ${theme.bgSurface}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Languages className="w-4 h-4 text-sky-600 shrink-0" />
                <h3 className="text-sm font-semibold truncate">Tra từ Hán–Việt</h3>
              </div>
              <button
                type="button"
                onClick={() => setLookupReq(null)}
                className="p-1.5 rounded-lg opacity-75 hover:opacity-100 touch-manipulation"
                aria-label="Đóng tra từ"
              >
                <X className="w-4 h-4" />
              </button>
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
                  className={`px-2.5 py-2 rounded-lg border text-xs font-medium shrink-0 touch-manipulation ${
                    lookupTab === 'sentence' ? theme.accentBg : theme.bgSidebar
                  }`}
                >
                  {lookupTab === 'sentence' ? 'Xem từ' : 'Dịch câu'}
                </button>
              )}
            </div>

            {activeLookupText ? (
              <div className="space-y-2.5">
                <div className={`rounded-xl border p-3 space-y-1.5 ${theme.bgSidebar}`}>
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <span className="text-lg font-bold tracking-wide">{activeLookupText}</span>
                    {offlineLookup.exact && (
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                        {offlineLookup.exact.pinyin}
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
                    <div className="space-y-1">
                      <p className="text-sm font-medium">{onlineTranslation}</p>
                      <p className={`text-[10px] ${theme.textMuted}`}>
                        Bản dịch nhanh miễn phí (không dùng AI — có thể mang tính tham khảo).
                      </p>
                    </div>
                  ) : (
                    <p className={`text-xs ${theme.textMuted}`}>
                      Chưa có trong từ điển cơ bản. Bạn có thể bấm Hanzii / 萌典 bên dưới để xem chi tiết.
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

                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  <div className="flex items-center gap-2 text-[11px]">
                    <a
                      href={`https://hanzii.net/search/word/${encodeURIComponent(activeLookupText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1 underline ${theme.accentText}`}
                    >
                      Hanzii <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={`https://www.moedict.tw/${encodeURIComponent(activeLookupText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1 underline ${theme.accentText}`}
                    >
                      萌典 <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {lookupReq.highlightRect && (
                      <div className="flex items-center gap-1 mr-1">
                        {(['amber', 'sky', 'emerald', 'rose'] as NoteColor[]).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setHighlightColor(c)}
                            aria-label={`Màu highlight ${NOTE_COLOR_MAP[c].label}`}
                            className={`w-5 h-5 rounded-full border-2 transition touch-manipulation ${NOTE_COLOR_MAP[c].dot} ${
                              highlightColor === c ? 'border-current scale-110' : 'border-transparent opacity-65'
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

        {privacyShield.active && (
          <div
            onClick={() => setPrivacyShield({ active: false, message: '' })}
            className="fixed inset-0 z-[65] bg-[#1A1918]/95 backdrop-blur-xl flex items-center justify-center p-6 text-center text-[#FAF8F4] overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex flex-wrap items-center justify-around gap-12 p-8 opacity-[0.14]"
            >
              {Array.from({ length: 10 }).map((_, idx) => (
                <span
                  key={idx}
                  className="text-xs sm:text-base font-bold tracking-widest whitespace-nowrap text-amber-200"
                  style={{ transform: 'rotate(-24deg)' }}
                >
                  {COPYRIGHT_WATERMARK}
                </span>
              ))}
            </div>
            <div className="relative z-10 max-w-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto">
                <EyeOff className="w-6 h-6 text-amber-400" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold">Bảo vệ bản quyền tài liệu</h2>
                <p className="text-xs text-[#D6D0C4] leading-relaxed">{privacyShield.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setPrivacyShield({ active: false, message: '' })}
                className="px-5 py-2.5 rounded-xl bg-[#2B5B84] hover:bg-[#346C9C] text-xs font-medium touch-manipulation"
              >
                Chạm để tiếp tục học
              </button>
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
            className={`flex-1 overflow-y-auto ios-scroll p-2.5 sm:p-6 protected-content transition ${privacyShield.active ? 'blur-xl select-none' : ''}`}
          >
            <div className="max-w-5xl mx-auto space-y-3 sm:space-y-4">
              {viewFormat === 'html' && activeBook?.htmlPath ? (
                <>
                  <div className={`sticky top-0 z-10 px-2.5 py-2 sm:p-2.5 rounded-xl border shadow-sm flex flex-wrap items-center justify-between gap-2 ${theme.bgSurface}`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setNoteMode((m) => !m)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 touch-manipulation ${noteMode ? 'bg-amber-500 text-white border-amber-600' : theme.bgSidebar}`}
                      >
                        <StickyNote className="w-3.5 h-3.5" />
                        <span>{noteMode ? 'Đang ghim: chạm vào trang' : 'Ghi chú'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={openManualLookup}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 touch-manipulation ${theme.bgSidebar}`}
                        title="Tra từ Hán–Việt nhanh (hoặc chạm trực tiếp vào chữ Hán trên trang)"
                      >
                        <Languages className="w-3.5 h-3.5" />
                        <span>Tra từ</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1 sm:gap-1.5 text-xs shrink-0">
                      <button type="button" onClick={() => setPdfZoom((z) => Math.max(50, z - 10))} className="p-1.5 sm:p-1 border rounded touch-manipulation" aria-label="Thu nhỏ"><ZoomOut className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => setPdfZoom(100)} className="font-mono px-1 hover:underline touch-manipulation" title="Đặt lại 100%">{pdfZoom}%</button>
                      <button type="button" onClick={() => setPdfZoom((z) => Math.min(250, z + 10))} className="p-1.5 sm:p-1 border rounded touch-manipulation" aria-label="Phóng to"><ZoomIn className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                  <ProtectedHtmlViewer
                    htmlPath={activeBook.htmlPath}
                    zoom={pdfZoom}
                    darkMode={darkMode}
                    htmlNotes={currentBookHtmlNotes}
                    noteMode={noteMode}
                    scrollContainerRef={readerMainRef}
                    scrollTargetPct={htmlScrollPct}
                    scrollSignal={htmlScrollSignal}
                    onAddNote={handleHtmlAddNote}
                    onOpenNote={handleHtmlOpenNote}
                    onLookupWord={handleLookupWord}
                    activeHighlight={lookupReq?.format === 'html' ? (lookupReq.highlightRect || null) : null}
                    activeHighlightColor={highlightColor}
                    onBlocked={showBlockedNotice}
                  />
                </>
              ) : activeBook?.pdfPath ? (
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
          </main>

          {currentTrack && (
            <footer className={`shrink-0 safe-bottom border-t shadow-lg z-20 ${theme.bgSurface}`}>
              <audio
                ref={audioRef}
                src={currentTrack.audioPath}
                playsInline
                preload="metadata"
                controlsList="nodownload noplaybackrate"
                onContextMenu={(e) => { e.preventDefault(); showBlockedNotice('general'); }}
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
                          <option value="ALL">Tất cả ({activeBook.audioTracks.length})</option>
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
          )}
        </div>
      </div>
    </>
  );
}
