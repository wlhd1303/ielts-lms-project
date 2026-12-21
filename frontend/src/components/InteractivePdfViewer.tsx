import { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';

// Cấu hình worker cho pdfjs-dist
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';

interface InteractivePdfViewerProps {
  pdfUrl: string;
  storageKey?: string;
}

interface FloatingMenuPosition {
  x: number;
  y: number;
  visible: boolean;
}

export interface PdfHighlightRect {
  leftPercent: number;
  topPercent: number;
  widthPercent: number;
  heightPercent: number;
}

export interface PdfHighlightGroup {
  id: string;
  text: string;
  pageNumber: number;
  rects: PdfHighlightRect[];
}

// Lấy backend URL chuẩn theo môi trường
const getBackendUrl = (): string => {
  const envUrl = (import.meta.env.VITE_API_URL || '').trim();
  if (envUrl.startsWith('http://') || envUrl.startsWith('https://')) {
    return envUrl.replace(/\/+$/, '');
  }
  return import.meta.env.PROD ? 'https://ielts-lms-project.onrender.com' : '';
};

// Chuẩn hóa link preview Google Drive cho iframe fallback
const getGoogleDriveEmbedUrl = (url: string) => {
  if (!url) return '';
  const m = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m) {
    return `https://drive.google.com/file/d/${m[1]}/preview`;
  }
  return url;
};

const getInitialPdfScale = (): number => {
  if (typeof window === 'undefined') return 1.15;
  if (window.innerWidth < 640) return 0.65;
  if (window.innerWidth < 1024) return 0.9;
  return 1.15;
};

export default function InteractivePdfViewer({ pdfUrl, storageKey }: InteractivePdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const floatingToolbarRef = useRef<HTMLDivElement>(null);
  const headerHighlightBtnRef = useRef<HTMLButtonElement>(null);
  const touchDetectTimerRef = useRef<number | null>(null);
  const pendingSelectionRangeRef = useRef<Range | null>(null);
  const toolbarInteractingRef = useRef(false);
  const lastTouchEndAtRef = useRef(0);
  const floatingMenuVisibleRef = useRef(false);
  const [viewMode, setViewMode] = useState<'interactive' | 'drive'>('interactive');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [scale, setScale] = useState<number>(() => getInitialPdfScale()); // Zoom scale
  const [renderedPages, setRenderedPages] = useState<number[]>([]);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [pdfDocVersion, setPdfDocVersion] = useState<number>(0);
  const [floatingMenu, setFloatingMenu] = useState<FloatingMenuPosition>({ x: 0, y: 0, visible: false });
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    floatingMenuVisibleRef.current = floatingMenu.visible;
  }, [floatingMenu.visible]);

  // Quản lý danh sách các vệt highlight dưới dạng Bounding Box overlay
  const [highlights, setHighlights] = useState<PdfHighlightGroup[]>(() => {
    if (storageKey) {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) {
        console.warn('Lỗi đọc highlight từ localStorage:', e);
      }
    }
    return [];
  });

  // Nạp lại danh sách highlight khi đổi storageKey (đổi bài / đổi đề)
  useEffect(() => {
    if (!storageKey) {
      setHighlights([]);
    } else {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          setHighlights(Array.isArray(parsed) ? parsed : []);
        } else {
          setHighlights([]);
        }
      } catch (e) {
        console.warn('Lỗi đọc highlight từ localStorage:', e);
        setHighlights([]);
      }
    }
    pendingSelectionRangeRef.current = null;
    setFloatingMenu((prev) => ({ ...prev, visible: false }));
    setConfirmClearAll(false);
  }, [storageKey]);

  const highlightCount = highlights.length;

  // Chuẩn hóa URL PDF (Nếu là URL ngoài hoặc Google Drive -> chuyển qua backend proxy có host rõ ràng)
  const getProxiedUrl = (url: string) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const base = getBackendUrl();
      return `${base}/api/booking/pdf-proxy?url=${encodeURIComponent(url)}`;
    }
    // Relative URL cục bộ (ví dụ: /sample-ielts-test.pdf)
    return url;
  };

  const pdfDocRef = useRef<any>(null);

  // Tải tài liệu PDF
  useEffect(() => {
    let isCancelled = false;
    let loadingTask: any = null;

    pdfDocRef.current = null;
    setPdfDoc(null);
    setRenderedPages([]);
    setNumPages(0);

    if (!pdfUrl || viewMode !== 'interactive') {
      setLoading(false);
      return;
    }

    const loadPdf = async () => {
      setLoading(true);
      setError(null);
      try {
        const targetUrl = getProxiedUrl(pdfUrl);
        loadingTask = pdfjsLib.getDocument({
          url: targetUrl,
          cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
          cMapPacked: true,
        });

        const doc = await loadingTask.promise;
        if (isCancelled) {
          try {
            Promise.resolve(doc?.destroy?.()).catch(() => {});
          } catch {
            // ignore
          }
          return;
        }
        pdfDocRef.current = doc;
        setPdfDoc(doc);
        setPdfDocVersion((v) => v + 1);
        setNumPages(doc.numPages);
        const pageArr = Array.from({ length: doc.numPages }, (_, i) => i + 1);
        setRenderedPages(pageArr);
      } catch (err: any) {
        if (!isCancelled) {
          console.error('Lỗi khi tải tài liệu PDF:', err);
          setError('Không thể tải hoặc hiển thị tài liệu PDF bằng bộ vẽ tương tác. Bạn có thể chuyển sang chế độ xem Google Drive gốc bên dưới.');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    loadPdf();

    return () => {
      isCancelled = true;
      pdfDocRef.current = null;
      if (loadingTask) {
        try {
          Promise.resolve(loadingTask.destroy?.()).catch(() => {});
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, [pdfUrl, viewMode]);

  const isRangeInPdfTextLayer = useCallback((range: Range): boolean => {
    const container = containerRef.current;
    if (!container || range.collapsed) return false;
    const textLayers = container.querySelectorAll('.pdf-text-layer');
    for (const layer of Array.from(textLayers)) {
      if (range.intersectsNode(layer)) {
        return true;
      }
    }
    return false;
  }, []);

  // Xử lý khi bôi đen chuột/cảm ứng để hiện Toolbar Highlight
  const detectPdfSelection = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      pendingSelectionRangeRef.current = null;
      setFloatingMenu((prev) => ({ ...prev, visible: false }));
      return;
    }

    const text = selection.toString().trim();
    if (text.length === 0) {
      pendingSelectionRangeRef.current = null;
      setFloatingMenu((prev) => ({ ...prev, visible: false }));
      return;
    }

    // Đảm bảo selection giao với .pdf-text-layer bên trong containerRef
    const range = selection.getRangeAt(0);
    if (!isRangeInPdfTextLayer(range)) {
      pendingSelectionRangeRef.current = null;
      setFloatingMenu((prev) => ({ ...prev, visible: false }));
      return;
    }

    pendingSelectionRangeRef.current = range.cloneRange();
    const rect = range.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setFloatingMenu({
        x: rect.left + rect.width / 2,
        y: Math.max(10, rect.top - 46),
        visible: true,
      });
    }
  }, [isRangeInPdfTextLayer]);

  const handleTouchEnd = () => {
    if (touchDetectTimerRef.current !== null) {
      window.clearTimeout(touchDetectTimerRef.current);
    }
    touchDetectTimerRef.current = window.setTimeout(() => {
      touchDetectTimerRef.current = null;
      if (!toolbarInteractingRef.current) {
        detectPdfSelection();
      }
    }, 120);
  };

  useEffect(() => {
    return () => {
      if (touchDetectTimerRef.current !== null) {
        window.clearTimeout(touchDetectTimerRef.current);
      }
    };
  }, []);

  // Lắng nghe mouseup toàn cục (kể cả nhả chuột ngoài khung) và selectionchange có debounce 80ms
  useEffect(() => {
    let selectionTimerId: number | null = null;

    const handleDocumentMouseUp = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        toolbarInteractingRef.current ||
        (target &&
          (floatingToolbarRef.current?.contains(target) ||
            headerHighlightBtnRef.current?.contains(target)))
      ) {
        return;
      }
      detectPdfSelection();
    };

    const handleSelectionChange = () => {
      if (toolbarInteractingRef.current) return;
      if (selectionTimerId !== null) {
        window.clearTimeout(selectionTimerId);
      }
      selectionTimerId = window.setTimeout(() => {
        selectionTimerId = null;
        if (toolbarInteractingRef.current) return;
        detectPdfSelection();
      }, 80);
    };

    document.addEventListener('mouseup', handleDocumentMouseUp);
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('mouseup', handleDocumentMouseUp);
      document.removeEventListener('selectionchange', handleSelectionChange);
      if (selectionTimerId !== null) {
        window.clearTimeout(selectionTimerId);
      }
    };
  }, [detectPdfSelection]);

  // Áp dụng Highlight vàng chuẩn xác bằng Bounding Box Overlays
  const applyHighlight = useCallback(() => {
    const selection = window.getSelection();
    const hasLiveInPdf =
      selection &&
      selection.rangeCount > 0 &&
      !selection.isCollapsed &&
      selection.toString().trim().length > 0 &&
      isRangeInPdfTextLayer(selection.getRangeAt(0));
    const range = hasLiveInPdf ? selection.getRangeAt(0) : pendingSelectionRangeRef.current;
    if (!range || range.collapsed) return;

    const text = (hasLiveInPdf ? selection.toString() : range.toString()).trim();
    if (!text) return;

    // Lấy toàn bộ bounding rects của các dòng văn bản được chọn
    const clientRects = Array.from(range.getClientRects());
    if (clientRects.length === 0) return;

    // Phân bổ từng rect vào đúng trang PDF tương ứng
    const rectsByPage = new Map<number, { pageContainer: HTMLElement; rects: PdfHighlightRect[] }>();

    for (const r of clientRects) {
      if (r.width <= 1 || r.height <= 1) continue;

      // Xác định phần tử trang PDF chứa rect này
      const midX = r.left + r.width / 2;
      const midY = r.top + r.height / 2;
      const elementAtPoint = document.elementFromPoint(midX, midY);
      const pageContainer = (elementAtPoint?.closest('.pdf-page-container') ||
        (range.startContainer instanceof Element
          ? range.startContainer
          : range.startContainer.parentElement
        )?.closest('.pdf-page-container')) as HTMLElement | null;

      if (!pageContainer) continue;

      const pageNum = parseInt(pageContainer.getAttribute('data-page-number') || '1', 10);
      const pageRect = pageContainer.getBoundingClientRect();

      // Tính phần trăm tọa độ tương đối (độc lập với độ phóng to zoom scale)
      const leftPercent = ((r.left - pageRect.left) / pageRect.width) * 100;
      const topPercent = ((r.top - pageRect.top) / pageRect.height) * 100;
      const widthPercent = (r.width / pageRect.width) * 100;
      const heightPercent = (r.height / pageRect.height) * 100;

      if (!rectsByPage.has(pageNum)) {
        rectsByPage.set(pageNum, { pageContainer, rects: [] });
      }
      rectsByPage.get(pageNum)!.rects.push({
        leftPercent,
        topPercent,
        widthPercent,
        heightPercent,
      });
    }

    if (rectsByPage.size > 0) {
      const newGroups: PdfHighlightGroup[] = [];
      const groupIdPrefix = 'hl_' + Date.now() + '_';

      rectsByPage.forEach((val, pNum) => {
        if (val.rects.length > 0) {
          newGroups.push({
            id: groupIdPrefix + pNum + '_' + Math.random().toString(36).slice(2, 6),
            text,
            pageNumber: pNum,
            rects: val.rects,
          });
        }
      });

      setHighlights((prev) => {
        const updated = [...prev, ...newGroups];
        if (storageKey) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(updated));
          } catch (e) {
            console.warn('Lỗi lưu highlight vào localStorage:', e);
          }
        }
        return updated;
      });
    }

    selection?.removeAllRanges();
    pendingSelectionRangeRef.current = null;
    setFloatingMenu((prev) => ({ ...prev, visible: false }));
  }, [storageKey, isRangeInPdfTextLayer]);

  // Bỏ Highlight khi nhấp trực tiếp vào đoạn văn bản đã highlight
  const handleContainerClick = (e: React.MouseEvent) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
      return;
    }

    // Sử dụng elementsFromPoint để bắt được lớp highlight bên dưới text layer
    const elements = document.elementsFromPoint(e.clientX, e.clientY);
    const hlItem = elements.find((el) => el.classList.contains('pdf-highlight-item')) as HTMLElement | undefined;

    if (hlItem) {
      const hlId = hlItem.getAttribute('data-highlight-id');
      if (hlId) {
        setHighlights((prev) => {
          const updated = prev.filter((h) => h.id !== hlId);
          if (storageKey) {
            try {
              localStorage.setItem(storageKey, JSON.stringify(updated));
            } catch (err) {
              console.warn('Lỗi cập nhật highlight:', err);
            }
          }
          return updated;
        });
        setFloatingMenu((prev) => ({ ...prev, visible: false }));
      }
    }
  };

  // Phím tắt Ctrl + H để Highlight nhanh (chỉ áp dụng khi selection thuộc .pdf-text-layer trong containerRef)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        const selection = window.getSelection();
        const hasLiveSelection =
          selection &&
          !selection.isCollapsed &&
          selection.toString().trim().length > 0 &&
          selection.rangeCount > 0;
        const liveInPdf = hasLiveSelection && isRangeInPdfTextLayer(selection.getRangeAt(0));

        if (hasLiveSelection && !liveInPdf) {
          return;
        }

        if (liveInPdf || (floatingMenuVisibleRef.current && pendingSelectionRangeRef.current)) {
          e.preventDefault();
          applyHighlight();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [applyHighlight, isRangeInPdfTextLayer]);

  // Xóa toàn bộ highlight trên tài liệu (2-tap inline confirm, không dùng window.confirm)
  const executeClearAllHighlights = () => {
    setHighlights([]);
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch (err) {}
    }
    setConfirmClearAll(false);
    setFloatingMenu((prev) => ({ ...prev, visible: false }));
  };

  useEffect(() => {
    if (!confirmClearAll) return;
    const t = window.setTimeout(() => setConfirmClearAll(false), 5000);
    return () => window.clearTimeout(t);
  }, [confirmClearAll]);

  return (
    <div className="relative w-full h-full flex flex-col bg-slate-800 select-none overflow-hidden">
      {/* Styles cho PDF.js Text Layer & Lớp Highlight Bounding Box IELTS */}
      <style>{`
        .pdf-page-container {
          position: relative;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25);
          background-color: white;
          margin: 0 auto 16px auto;
          border-radius: 6px;
          overflow: hidden;
        }
        .pdf-highlight-layer {
          position: absolute;
          left: 0;
          top: 0;
          right: 0;
          bottom: 0;
          pointer-events: none;
          z-index: 10;
        }
        .pdf-highlight-item {
          position: absolute;
          background-color: rgba(253, 224, 71, 0.65) !important;
          box-shadow: 0 0 0 1px rgba(234, 179, 8, 0.5);
          border-radius: 3px;
          mix-blend-mode: multiply;
          pointer-events: auto;
          cursor: pointer;
          transition: background-color 0.15s ease, box-shadow 0.15s ease;
        }
        .pdf-highlight-item:hover {
          background-color: rgba(250, 204, 21, 0.9) !important;
          box-shadow: 0 0 0 1.5px rgba(202, 138, 4, 0.9);
        }
        .pdf-text-layer {
          position: absolute;
          left: 0;
          top: 0;
          right: 0;
          bottom: 0;
          overflow: hidden;
          opacity: 1;
          line-height: 1;
          user-select: text;
          -webkit-user-select: text;
          z-index: 20;
        }
        .pdf-text-layer span {
          color: transparent;
          position: absolute;
          white-space: pre;
          cursor: text;
          transform-origin: 0% 0%;
        }
        .pdf-text-layer ::selection {
          background: rgba(250, 204, 21, 0.45);
        }
      `}</style>

      {/* Floating Highlight Toolbar khi bôi đen text */}
      {floatingMenu.visible && (
        <div
          ref={floatingToolbarRef}
          style={{
            left: `${Math.min(Math.max(120, window.innerWidth - 120), Math.max(120, floatingMenu.x))}px`,
            top: `${floatingMenu.y}px`,
          }}
          onMouseDown={(e) => e.preventDefault()}
          onMouseUp={(e) => e.stopPropagation()}
          onTouchStart={() => {
            toolbarInteractingRef.current = true;
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            toolbarInteractingRef.current = false;
          }}
          onTouchCancel={() => {
            toolbarInteractingRef.current = false;
          }}
          className="fixed z-50 -translate-x-1/2 flex items-center gap-1 bg-slate-900/95 backdrop-blur-md text-white px-2 py-1 rounded-xl shadow-2xl border border-slate-700 text-xs animate-in fade-in zoom-in-95 duration-150"
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onTouchStart={() => {
              toolbarInteractingRef.current = true;
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toolbarInteractingRef.current = false;
              lastTouchEndAtRef.current = Date.now();
              applyHighlight();
            }}
            onTouchCancel={() => {
              toolbarInteractingRef.current = false;
            }}
            onClick={() => {
              if (Date.now() - lastTouchEndAtRef.current < 400) return;
              applyHighlight();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-lg font-black transition-all cursor-pointer shadow-sm"
          >
            <span>🖍️</span>
            <span>Highlight (Ctrl+H)</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onTouchStart={() => {
              toolbarInteractingRef.current = true;
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toolbarInteractingRef.current = false;
              lastTouchEndAtRef.current = Date.now();
              pendingSelectionRangeRef.current = null;
              setFloatingMenu((prev) => ({ ...prev, visible: false }));
            }}
            onTouchCancel={() => {
              toolbarInteractingRef.current = false;
            }}
            onClick={() => {
              if (Date.now() - lastTouchEndAtRef.current < 400) return;
              pendingSelectionRangeRef.current = null;
              setFloatingMenu((prev) => ({ ...prev, visible: false }));
            }}
            className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
            title="Đóng"
          >
            ✕
          </button>
        </div>
      )}

      {/* Top Toolbar: Điều khiển Chế độ xem, Zoom, Số trang, Xóa highlight */}
      <div className="min-h-11 py-1.5 px-2.5 sm:px-4 bg-slate-900/90 backdrop-blur-md border-b border-slate-700/80 flex items-center justify-between gap-1.5 flex-wrap shrink-0 text-white z-10">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Chuyển đổi giữa Chế độ Highlight và Chế độ Drive Preview */}
          <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('interactive')}
              className={`px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${
                viewMode === 'interactive'
                  ? 'bg-amber-400 text-slate-900 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Chế độ xem tương tác: Cho phép bôi đen để highlight trực tiếp trên PDF"
            >
              🖍️ Highlight PDF
            </button>
            <button
              type="button"
              onClick={() => setViewMode('drive')}
              className={`px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${
                viewMode === 'drive'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Chế độ xem Google Drive Viewer gốc"
            >
              👁️ Google Drive Gốc
            </button>
          </div>

          {viewMode === 'interactive' && floatingMenu.visible && (
            <button
              ref={headerHighlightBtnRef}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onTouchStart={() => {
                toolbarInteractingRef.current = true;
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toolbarInteractingRef.current = false;
                lastTouchEndAtRef.current = Date.now();
                applyHighlight();
              }}
              onTouchCancel={() => {
                toolbarInteractingRef.current = false;
              }}
              onClick={() => {
                if (Date.now() - lastTouchEndAtRef.current < 400) return;
                applyHighlight();
              }}
              className="px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-lg text-[11px] font-black transition-all cursor-pointer shadow-sm"
            >
              🖍️ Highlight đoạn đã chọn
            </button>
          )}

          {viewMode === 'interactive' && highlightCount > 0 && (
            <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full font-bold hidden sm:inline-block">
              {highlightCount} đoạn highlight
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {viewMode === 'interactive' && (
            <>
              {/* Zoom controls */}
              <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700 text-xs">
                <button
                  type="button"
                  onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
                  className="px-2 py-1 text-slate-300 hover:text-white hover:bg-slate-700 rounded-md transition-colors cursor-pointer font-bold"
                  title="Thu nhỏ"
                >
                  −
                </button>
                <span className="px-2 py-0.5 font-mono text-[11px] font-bold text-slate-300 min-w-12 text-center">
                  {Math.round(scale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setScale((s) => Math.min(2.0, Number((s + 0.15).toFixed(2))))}
                  className="px-2 py-1 text-slate-300 hover:text-white hover:bg-slate-700 rounded-md transition-colors cursor-pointer font-bold"
                  title="Phóng to"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => setScale(getInitialPdfScale())}
                  className="px-2 py-1 text-[10px] text-slate-400 hover:text-white hover:bg-slate-700 rounded-md transition-colors cursor-pointer border-l border-slate-700"
                  title="Đặt lại tỷ lệ mặc định"
                >
                  Reset
                </button>
              </div>

              {/* Xóa toàn bộ highlight (2-tap inline confirm) */}
              {highlightCount > 0 && !confirmClearAll && (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="px-2 py-1 text-[11px] font-bold text-rose-300 hover:text-white hover:bg-rose-900/40 border border-rose-800/60 rounded-lg transition-all cursor-pointer"
                >
                  🧹 Xóa Highlight ({highlightCount})
                </button>
              )}
              {highlightCount > 0 && confirmClearAll && (
                <div className="flex items-center gap-1 bg-rose-950/90 border border-rose-600 px-1.5 py-0.5 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={executeClearAllHighlights}
                    className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 text-white font-black rounded cursor-pointer"
                  >
                    Xác nhận xóa ({highlightCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-1.5 py-0.5 text-slate-300 hover:text-white font-bold cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              )}
            </>
          )}

          {/* Mở tab mới */}
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1 text-[11px] font-bold text-blue-300 hover:text-white bg-blue-950/60 hover:bg-blue-900 border border-blue-800 rounded-lg transition-all flex items-center gap-1"
            title="Mở PDF gốc ở tab mới"
          >
            <span>Mở tab mới</span>
            <span>↗</span>
          </a>
        </div>
      </div>

      {/* Hiển thị PDF theo chế độ được chọn */}
      {viewMode === 'drive' ? (
        <div className="flex-1 min-h-0 w-full h-full bg-slate-900">
          <iframe
            src={getGoogleDriveEmbedUrl(pdfUrl)}
            className="w-full h-full border-none"
            title="Google Drive PDF Viewer"
            allow="autoplay"
          />
        </div>
      ) : (
        /* Vùng hiển thị cuộn các trang PDF Interactive */
        <div
          ref={containerRef}
          onTouchEnd={handleTouchEnd}
          onClick={handleContainerClick}
          className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 custom-scrollbar select-text bg-slate-900/60 flex flex-col items-center"
        >
          {loading && (
            <div className="my-auto flex flex-col items-center justify-center p-8 text-center text-slate-300">
              <div className="w-10 h-10 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mb-4"></div>
              <p className="text-sm font-bold text-white">Đang tải và xử lý tài liệu PDF...</p>
              <p className="text-xs text-slate-400 mt-1">Đang phân giải link Drive và thiết lập công cụ Highlight...</p>
            </div>
          )}

          {error && (
            <div className="my-auto max-w-md bg-rose-950/60 border border-rose-800 text-rose-200 p-6 rounded-2xl text-center space-y-3">
              <div className="text-3xl">⚠️</div>
              <h4 className="text-sm font-black text-white">Không thể hiển thị tài liệu PDF</h4>
              <p className="text-xs text-rose-300/90 leading-relaxed">{error}</p>
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2">
                <button
                  onClick={() => setViewMode('drive')}
                  className="w-full sm:w-auto px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
                >
                  👁️ Xem bằng Google Drive Gốc
                </button>
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all border border-slate-700 text-center"
                >
                  Mở link trực tiếp ↗
                </a>
              </div>
            </div>
          )}

          {!loading && !error && (
            <div className="w-full flex flex-col items-center">
              {renderedPages.map((pageNo) => (
                <PdfPageItem
                  key={`${pageNo}_${scale}_${pdfDocVersion}`}
                  pageNumber={pageNo}
                  scale={scale}
                  pdfDoc={pdfDoc}
                  pdfDocVersion={pdfDocVersion}
                  pageHighlights={highlights.filter((h) => h.pageNumber === pageNo)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Subcomponent hiển thị từng trang PDF riêng lẻ kèm Lớp Highlight
function PdfPageItem({
  pageNumber,
  scale,
  pdfDoc,
  pdfDocVersion,
  pageHighlights,
}: {
  pageNumber: number;
  scale: number;
  pdfDoc: any;
  pdfDocVersion: number;
  pageHighlights: PdfHighlightGroup[];
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<any>(null);
  const textLayerTaskRef = useRef<any>(null);
  const retryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || !textLayerRef.current) return;

    let cancelled = false;
    let hasRetried = false;

    const isCancellationError = (err: any) => {
      if (!err) return false;
      const name = String(err?.name || '');
      const message = String(err?.message || '');
      return (
        name === 'RenderingCancelledException' ||
        name === 'AbortException' ||
        message.includes('Rendering cancelled') ||
        message.includes('cancelled') ||
        message.includes('abort')
      );
    };

    const cancelActiveTasks = async () => {
      const prevRenderTask = renderTaskRef.current;
      if (prevRenderTask) {
        renderTaskRef.current = null;
        try {
          if (typeof prevRenderTask.cancel === 'function') {
            prevRenderTask.cancel();
          }
        } catch {
          // ignore
        }
        try {
          await prevRenderTask.promise;
        } catch {
          // ignore cancelled render settlement
        }
      }

      const prevTextTask = textLayerTaskRef.current;
      if (prevTextTask) {
        textLayerTaskRef.current = null;
        try {
          if (typeof prevTextTask.cancel === 'function') {
            prevTextTask.cancel();
          }
        } catch {
          // ignore
        }
        try {
          await prevTextTask.promise;
        } catch {
          // ignore cancelled text layer settlement
        }
      }
    };

    const runRender = async () => {
      if (cancelled) return;
      await cancelActiveTasks();
      if (cancelled) return;

      const canvas = canvasRef.current;
      const textLayerDiv = textLayerRef.current;
      if (!canvas || !textLayerDiv) return;

      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const outputScale = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx || cancelled) return;

        const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;
        const renderTask = page.render({
          canvasContext: ctx,
          transform,
          viewport,
        });
        renderTaskRef.current = renderTask;

        await renderTask.promise;
        if (renderTaskRef.current === renderTask) {
          renderTaskRef.current = null;
        }
        if (cancelled) return;

        textLayerDiv.innerHTML = '';
        textLayerDiv.style.width = `${Math.floor(viewport.width)}px`;
        textLayerDiv.style.height = `${Math.floor(viewport.height)}px`;
        textLayerDiv.style.setProperty('--scale-factor', `${scale}`);

        const textContent = await page.getTextContent();
        if (cancelled) return;

        textLayerDiv.innerHTML = '';
        const textTask = pdfjsLib.renderTextLayer({
          textContentSource: textContent,
          container: textLayerDiv,
          viewport,
          textDivs: [],
        });
        textLayerTaskRef.current = textTask;

        await textTask.promise;
        if (textLayerTaskRef.current === textTask) {
          textLayerTaskRef.current = null;
        }
      } catch (err: any) {
        if (cancelled || isCancellationError(err)) {
          return;
        }
        console.error(`Lỗi khi render trang ${pageNumber}:`, err);
        if (!hasRetried && !cancelled) {
          hasRetried = true;
          if (retryTimerRef.current !== null) {
            window.clearTimeout(retryTimerRef.current);
          }
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            if (!cancelled) {
              runRender();
            }
          }, 300);
        }
      }
    };

    runRender();

    return () => {
      cancelled = true;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (renderTaskRef.current) {
        try {
          if (typeof renderTaskRef.current.cancel === 'function') {
            renderTaskRef.current.cancel();
          }
        } catch {
          // ignore
        }
      }
      if (textLayerTaskRef.current) {
        try {
          if (typeof textLayerTaskRef.current.cancel === 'function') {
            textLayerTaskRef.current.cancel();
          }
        } catch {
          // ignore
        }
      }
    };
  }, [pageNumber, scale, pdfDoc, pdfDocVersion]);

  return (
    <div
      className="pdf-page-container relative group"
      data-page-number={pageNumber}
    >
      <div className="absolute top-2 right-2 z-30 px-2 py-0.5 bg-slate-900/60 backdrop-blur-sm text-slate-300 text-[10px] font-mono rounded font-bold opacity-0 group-hover:opacity-100 transition-opacity">
        Trang {pageNumber}
      </div>
      <canvas ref={canvasRef} className="block" />

      {/* Lớp Highlight Bounding Box dạ quang chuẩn nét */}
      <div className="pdf-highlight-layer">
        {pageHighlights.map((group) =>
          group.rects.map((rect, idx) => (
            <div
              key={`${group.id}_${idx}`}
              data-highlight-id={group.id}
              className="pdf-highlight-item"
              title="Nhấp vào để xóa highlight đoạn này"
              style={{
                left: `${rect.leftPercent}%`,
                top: `${rect.topPercent}%`,
                width: `${rect.widthPercent}%`,
                height: `${rect.heightPercent}%`,
              }}
            />
          ))
        )}
      </div>

      <div ref={textLayerRef} className="pdf-textLayer pdf-text-layer" />
    </div>
  );
}
