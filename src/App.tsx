import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  BookOpen, FileText, Headphones, Search, CheckCircle2, Circle,
  ChevronRight, ChevronDown, PanelLeftClose, PanelLeftOpen,
  Sun, Moon, LogOut, User, Play, Pause, RotateCcw, RotateCw,
  Repeat, ChevronUp, ZoomIn, ZoomOut, ChevronLeft, X, BookMarked,
  Check, Volume2, SkipBack, SkipForward, ShieldAlert, EyeOff,
} from 'lucide-react';
import { loadCurriculum, BookItem } from './data/loadCurriculum';
import { supabase, isSupabaseConfigured } from './lib/supabase';

const CURRICULUM_DATA = loadCurriculum();
const COPYRIGHT_WATERMARK = 'Vui lòng đọc trên web không sao lưu. Cảm ơn.';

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

const STORAGE_KEYS = {
  USERS: 'duongdai_users_v1',
  SESSION: 'duongdai_session_v1',
  PROGRESS_PREFIX: 'duongdai_progress_v2_',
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

function injectHtmlProtection(rawHtml: string, sourceUrl: string): string {
  const baseHref = sourceUrl.replace(/[^/]*$/, '');
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(rawHtml);
  const viewportMeta = hasViewport
    ? ''
    : '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0" />';

  const protectionHead = `
${viewportMeta}
<base href="${baseHref.replace(/"/g, '&quot;')}" />
<style id="duongdai-protect-css">
  html, body {
    -webkit-text-size-adjust: 100%;
    -webkit-overflow-scrolling: touch;
    max-width: 100%;
    overflow-x: auto;
    -webkit-user-select: none !important;
    -moz-user-select: none !important;
    -ms-user-select: none !important;
    user-select: none !important;
    -webkit-touch-callout: none !important;
  }
  img, svg, canvas, table {
    max-width: 100%;
  }
  img, svg, canvas {
    -webkit-user-drag: none !important;
    pointer-events: none;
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
    function notifyBlocked(reason) {
      try { window.parent.postMessage({ type: 'DUONGDAI_BLOCKED_ACTION', reason: reason || 'general' }, '*'); } catch (e) {}
    }
    window.print = function () { notifyBlocked('print'); };
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); notifyBlocked('general'); }, true);
    document.addEventListener('copy', function (e) { e.preventDefault(); notifyBlocked('general'); }, true);
    document.addEventListener('cut', function (e) { e.preventDefault(); notifyBlocked('general'); }, true);
    document.addEventListener('dragstart', function (e) { e.preventDefault(); }, true);
    window.addEventListener('beforeprint', function (e) { e.preventDefault(); notifyBlocked('print'); }, true);
    document.addEventListener('keyup', function (e) {
      if ((e.key || '') === 'PrintScreen') {
        e.preventDefault();
        notifyBlocked('screenshot');
      }
    }, true);
    document.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase();
      var ctrl = e.ctrlKey || e.metaKey;
      var isShot =
        e.key === 'PrintScreen' ||
        (e.metaKey && e.shiftKey && (k === '3' || k === '4' || k === '5' || k === 's'));
      if (isShot) {
        e.preventDefault();
        e.stopPropagation();
        notifyBlocked('screenshot');
        return;
      }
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

  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head([^>]*)>/i, `<head$1>${protectionHead}`);
  }
  if (/<html[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<html([^>]*)>/i, `<html$1><head>${protectionHead}</head>`);
  }
  return `<!doctype html><html><head>${protectionHead}</head><body>${rawHtml}</body></html>`;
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
  onVisible: (p: number) => void;
  onBlocked: (reason?: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2);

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
          return renderTask.promise;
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

  return (
    <div
      ref={containerRef}
      id={`pdf-page-${pageNumber}`}
      style={{ minHeight: `${estHeight}px`, minWidth: `${estWidth}px` }}
      className="flex flex-col items-center justify-center relative"
      onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
      onDragStart={(e) => e.preventDefault()}
    >
      {shouldRender ? (
        <canvas
          ref={canvasRef}
          onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
          onDragStart={(e) => e.preventDefault()}
          className="shadow-md rounded bg-white max-w-none block select-none"
        />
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
  onBlocked,
}: {
  pdfPath: string;
  zoom: number;
  onNumPages: (n: number) => void;
  onPageChange: (p: number) => void;
  jumpToPage: number;
  jumpSignal: number;
  darkMode: boolean;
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
      {!loading && pdfDoc && Array.from({ length: numPages }, (_, idx) => (
        <LazyPdfPage
          key={`${pdfPath}-${idx + 1}`}
          pdfDoc={pdfDoc}
          pageNumber={idx + 1}
          renderScale={renderScale}
          estWidth={scaledW}
          estHeight={scaledH}
          isCompact={isCompact}
          darkMode={darkMode}
          onVisible={onPageChange}
          onBlocked={onBlocked}
        />
      ))}
    </div>
  );
}

function ProtectedHtmlViewer({
  htmlPath,
  title,
  iframeRef,
  onLoad,
  darkMode,
  onBlocked,
}: {
  htmlPath: string;
  title: string;
  iframeRef: React.RefObject<HTMLIFrameElement>;
  onLoad: () => void;
  darkMode: boolean;
  onBlocked: (reason?: string) => void;
}) {
  const [srcDoc, setSrcDoc] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    setSrcDoc('');

    fetch(htmlPath)
      .then((res) => {
        if (!res.ok) throw new Error('Không thể tải tài liệu HTML. Vui lòng kiểm tra lại kết nối hoặc cấu hình CORS.');
        return res.text();
      })
      .then((html) => {
        if (cancelled) return;
        setSrcDoc(injectHtmlProtection(html, htmlPath));
        setLoading(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setErrorMsg(err.message || 'Không thể mở tài liệu HTML.');
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [htmlPath]);

  if (errorMsg) {
    return (
      <div className={`p-6 sm:p-8 rounded-xl border text-center text-sm space-y-2 ${darkMode ? 'bg-[#252422] border-[#353330]' : 'bg-white border-[#E6DFD3]'}`}>
        <p className="font-medium text-amber-600 dark:text-amber-400">{errorMsg}</p>
      </div>
    );
  }

  return (
    <div
      className="relative protected-content rounded-xl border overflow-hidden bg-white"
      onContextMenu={(e) => { e.preventDefault(); onBlocked('general'); }}
    >
      {loading ? (
        <div className={`h-[62dvh] sm:h-[74dvh] flex items-center justify-center text-xs ${darkMode ? 'bg-[#262522] text-[#A8A298]' : 'bg-[#F0ECE2] text-[#6E685F]'}`}>
          Đang tải tài liệu HTML...
        </div>
      ) : (
        <div className="ios-scroll overflow-auto h-[64dvh] sm:h-[74dvh] w-full">
          <iframe
            ref={iframeRef}
            onLoad={onLoad}
            title={title}
            srcDoc={srcDoc}
            sandbox="allow-scripts allow-same-origin"
            className="w-full h-full min-h-[64dvh] sm:min-h-[74dvh] bg-white block border-0"
          />
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => safeStorageGet(STORAGE_KEYS.THEME, false));
  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.THEME, darkMode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', darkMode ? '#1A1918' : '#FAF8F4');
  }, [darkMode]);

  const [users, setUsers] = useState<UserAccount[]>(() => safeStorageGet<UserAccount[]>(STORAGE_KEYS.USERS, []));
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() =>
    isSupabaseConfigured ? null : safeStorageGet(STORAGE_KEYS.SESSION, null)
  );
  const [authChecking, setAuthChecking] = useState<boolean>(isSupabaseConfigured);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authInfo, setAuthInfo] = useState('');

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedVolumes, setExpandedVolumes] = useState<Record<string, boolean>>({ 'quyen-1': true });

  const allBooks = useMemo(() => CURRICULUM_DATA.flatMap((v) => v.books), []);
  const [progress, setProgress] = useState<UserProgress>({
    completedIds: [], lastBookId: allBooks[0]?.id || null, lastViewFormat: 'html', pdfPages: {},
  });
  const [activeBookId, setActiveBookId] = useState<string>(allBooks[0]?.id || '');
  const [viewFormat, setViewFormat] = useState<'html' | 'pdf'>('html');
  const [pdfZoom, setPdfZoom] = useState(100);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfNumPages, setPdfNumPages] = useState(1);
  const [jumpTarget, setJumpTarget] = useState(1);
  const [jumpSignal, setJumpSignal] = useState(0);
  const [pageInput, setPageInput] = useState('1');
  const [protectionToast, setProtectionToast] = useState('');
  const [privacyShield, setPrivacyShield] = useState<{ active: boolean; message: string }>({
    active: false,
    message: '',
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const readerMainRef = useRef<HTMLElement | null>(null);
  const htmlIframeRef = useRef<HTMLIFrameElement | null>(null);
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

  // Global anti-screenshot, anti-print, anti-save, anti-devtools & privacy curtain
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
      if (document.activeElement === htmlIframeRef.current) return;
      setPrivacyShield({
        active: true,
        message: 'Nội dung đã tạm ẩn khi mở ứng dụng khác hoặc công cụ chụp màn hình.',
      });
    };

    const onMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'DUONGDAI_BLOCKED_ACTION') {
        showBlockedNotice(e.data.reason || 'general');
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('beforeprint', onBeforePrint, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('message', onMessage);

    return () => {
      window.print = originalPrint;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('beforeprint', onBeforePrint, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('message', onMessage);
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

  const activeBook = useMemo(() => allBooks.find((b) => b.id === activeBookId) || allBooks[0], [allBooks, activeBookId]);
  const activeVolume = useMemo(() => CURRICULUM_DATA.find((v) => v.id === activeBook?.volumeId) || CURRICULUM_DATA[0], [activeBook]);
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

  // Load user progress from Supabase (or localStorage fallback)
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;

    const applySaved = (saved: UserProgress) => {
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

    const localFallback = safeStorageGet<UserProgress>(STORAGE_KEYS.PROGRESS_PREFIX + currentUser.id, {
      completedIds: [], lastBookId: allBooks[0]?.id || null, lastViewFormat: 'html', pdfPages: {},
    });

    if (!supabase) {
      applySaved(localFallback);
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
          applySaved(remote);
        } else {
          applySaved(localFallback);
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

  useEffect(() => {
    zoomRef.current = pdfZoom;
    try {
      const doc = htmlIframeRef.current?.contentDocument;
      if (doc?.documentElement) {
        (doc.documentElement.style as any).zoom = String(pdfZoom / 100);
      }
    } catch {}
  }, [pdfZoom]);

  const attachZoomGestures = (target: HTMLElement | Document | null) => {
    if (!target) return () => {};
    const onWheel = (e: Event) => {
      const we = e as WheelEvent;
      if (!we.ctrlKey && !we.metaKey) return;
      we.preventDefault();
      const step = we.deltaY < 0 ? 10 : -10;
      setPdfZoom((z) => Math.max(50, Math.min(250, z + step)));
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
        setPdfZoom(Math.max(50, Math.min(250, Math.round(pinchRef.current.startZoom * ratio))));
      }
    };
    const onTouchEnd = () => { pinchRef.current = null; };

    target.addEventListener('wheel', onWheel, { passive: false });
    target.addEventListener('touchstart', onTouchStart, { passive: true });
    target.addEventListener('touchmove', onTouchMove, { passive: false });
    target.addEventListener('touchend', onTouchEnd);
    target.addEventListener('touchcancel', onTouchEnd);

    return () => {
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

  const handleHtmlIframeLoad = () => {
    try {
      const doc = htmlIframeRef.current?.contentDocument;
      if (!doc) return;
      if (doc.documentElement) {
        (doc.documentElement.style as any).zoom = String(zoomRef.current / 100);
      }
      attachZoomGestures(doc);
    } catch {}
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
    setAuthInfo('');
    const em = authEmail.trim().toLowerCase();
    if (!em || !authPassword || (authMode === 'register' && !authName.trim())) {
      return setAuthError('Vui lòng nhập đầy đủ thông tin.');
    }
    if (authMode === 'register' && authPassword.length < 6) {
      return setAuthError('Mật khẩu cần tối thiểu 6 ký tự.');
    }

    if (supabase) {
      setAuthSubmitting(true);
      try {
        if (authMode === 'login') {
          const { error } = await supabase.auth.signInWithPassword({ email: em, password: authPassword });
          if (error) setAuthError(error.message === 'Invalid login credentials' ? 'Sai email hoặc mật khẩu.' : error.message);
        } else {
          const { data, error } = await supabase.auth.signUp({
            email: em,
            password: authPassword,
            options: { data: { full_name: authName.trim() } },
          });
          if (error) {
            setAuthError(error.message);
          } else if (!data.session) {
            setAuthInfo('Đăng ký thành công! Vui lòng kiểm tra hộp thư để xác nhận email rồi đăng nhập.');
            setAuthMode('login');
          }
        }
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }

    if (authMode === 'login') {
      const found = users.find((u) => u.email.toLowerCase() === em && u.password === authPassword);
      if (!found) return setAuthError('Sai email hoặc mật khẩu.');
      setCurrentUser(found);
      safeStorageSet(STORAGE_KEYS.SESSION, found);
    } else {
      if (users.some((u) => u.email.toLowerCase() === em)) {
        return setAuthError('Email này đã được đăng ký.');
      }
      const nu: UserAccount = { id: `u-${Date.now()}`, name: authName.trim(), email: em, password: authPassword };
      const next = [...users, nu];
      setUsers(next);
      safeStorageSet(STORAGE_KEYS.USERS, next);
      setCurrentUser(nu);
      safeStorageSet(STORAGE_KEYS.SESSION, nu);
    }
  };

  const handleLogout = async () => {
    setPrivacyShield({ active: false, message: '' });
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
                <strong>Lưu ý bản quyền:</strong> Tài liệu chỉ dùng để học trực tuyến. Nghiêm cấm tải xuống, in ấn, chụp ảnh hoặc quay màn hình dưới mọi hình thức.
              </span>
            </div>
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authMode === 'register' && (
                <input type="text" placeholder="Họ và tên" value={authName} onChange={(e) => setAuthName(e.target.value)} className={`w-full px-3 py-2.5 rounded-lg border text-base sm:text-sm ${theme.bgInput}`} />
              )}
              <input type="email" inputMode="email" autoCapitalize="none" placeholder="Email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} className={`w-full px-3 py-2.5 rounded-lg border text-base sm:text-sm ${theme.bgInput}`} />
              <input type="password" placeholder="Mật khẩu" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} className={`w-full px-3 py-2.5 rounded-lg border text-base sm:text-sm ${theme.bgInput}`} />
              {authError && <p className="text-xs text-red-500">{authError}</p>}
              {authInfo && <p className="text-xs text-emerald-600">{authInfo}</p>}
              <button type="submit" disabled={authSubmitting} className={`w-full py-2.5 rounded-lg text-sm font-medium touch-manipulation disabled:opacity-60 ${theme.accentBg}`}>
                {authSubmitting ? 'Đang xử lý...' : authMode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
              </button>
            </form>
            <div className="mt-4 flex flex-col gap-2">
              <button type="button" onClick={() => { setAuthMode((m) => (m === 'login' ? 'register' : 'login')); setAuthError(''); setAuthInfo(''); }} className={`text-xs py-1 underline touch-manipulation ${theme.textMuted}`}>
                {authMode === 'login' ? 'Chưa có tài khoản? Đăng ký mới' : 'Đã có tài khoản? Đăng nhập'}
              </button>
            </div>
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

  const renderSidebar = () => (
    <div className="flex flex-col h-full safe-top safe-bottom">
      <div className={`px-4 py-3.5 border-b flex items-center justify-between ${theme.borderSubtle}`}>
        <div className="flex items-center gap-2"><BookMarked className={`w-5 h-5 ${theme.accentText}`} /><span className="text-sm font-semibold">Giáo trình Đương Đại</span></div>
        <button type="button" onClick={() => setMobileDrawerOpen(false)} className="lg:hidden p-2 -mr-1 touch-manipulation" aria-label="Đóng mục lục"><X className="w-5 h-5" /></button>
      </div>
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

        {privacyShield.active && (
          <div
            onClick={() => setPrivacyShield({ active: false, message: '' })}
            className="fixed inset-0 z-[65] bg-[#1A1918]/95 backdrop-blur-xl flex items-center justify-center p-6 text-center text-[#FAF8F4] overflow-hidden"
          >
            {/* Watermark bản quyền chỉ xuất hiện trên lớp màn che khi chụp màn hình / in ấn */}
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

        {sidebarOpen && <aside className={`hidden lg:flex w-[285px] shrink-0 border-r flex-col ${theme.bgSidebar}`}>{renderSidebar()}</aside>}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-black/45" onClick={() => setMobileDrawerOpen(false)} />
            <aside className={`relative z-50 w-[290px] max-w-[85vw] h-[100dvh] border-r flex-col flex ${theme.bgSidebar}`}>{renderSidebar()}</aside>
          </div>
        )}

        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <header className={`safe-top shrink-0 border-b px-2.5 sm:px-4 min-h-[3.25rem] py-1.5 flex items-center justify-between gap-1.5 sm:gap-2 ${theme.bgSurface}`}>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <button type="button" onClick={() => setMobileDrawerOpen(true)} className="lg:hidden p-2 -ml-1 rounded-lg touch-manipulation" aria-label="Mở mục lục">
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
              if (tag === 'INPUT' || tag === 'SELECT' || tag === 'BUTTON') return;
              e.preventDefault();
              showBlockedNotice('general');
            }}
            className={`flex-1 overflow-y-auto ios-scroll p-2.5 sm:p-6 protected-content transition ${privacyShield.active ? 'blur-xl select-none' : ''}`}
          >
            <div className="max-w-4xl mx-auto space-y-3 sm:space-y-4">
              {viewFormat === 'html' && activeBook?.htmlPath ? (
                <>
                  <div className={`sticky top-0 z-10 px-2.5 py-2 sm:p-2.5 rounded-xl border shadow-sm flex items-center justify-between gap-2 ${theme.bgSurface}`}>
                    <span className={`text-[11px] truncate ${theme.textMuted}`}>Chụm 2 ngón tay hoặc bấm +/- để thu phóng</span>
                    <div className="flex items-center gap-1 sm:gap-1.5 text-xs shrink-0">
                      <button type="button" onClick={() => setPdfZoom((z) => Math.max(50, z - 10))} className="p-1.5 sm:p-1 border rounded touch-manipulation" aria-label="Thu nhỏ"><ZoomOut className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => setPdfZoom(100)} className="font-mono px-1 hover:underline touch-manipulation" title="Đặt lại 100%">{pdfZoom}%</button>
                      <button type="button" onClick={() => setPdfZoom((z) => Math.min(250, z + 10))} className="p-1.5 sm:p-1 border rounded touch-manipulation" aria-label="Phóng to"><ZoomIn className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                  <ProtectedHtmlViewer
                    htmlPath={activeBook.htmlPath}
                    title={activeBook.titleVi}
                    iframeRef={htmlIframeRef}
                    onLoad={handleHtmlIframeLoad}
                    darkMode={darkMode}
                    onBlocked={showBlockedNotice}
                  />
                </>
              ) : activeBook?.pdfPath ? (
                <>
                  <div className={`sticky top-0 z-10 px-2.5 py-2 sm:p-2.5 rounded-xl border shadow-sm flex flex-wrap items-center justify-between gap-2 ${theme.bgSurface}`}>
                    <span className="hidden sm:flex text-xs font-medium items-center gap-1.5 truncate max-w-xs">
                      <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                      {activeBook.titleVi}
                    </span>
                    <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 text-xs">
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
