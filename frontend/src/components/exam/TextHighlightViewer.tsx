import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { normalizeImageUrl, getGoogleDriveFileId } from '../../types/eventExamTypes';
import {
  type HighlightRange,
  mergeRanges,
  subtractRange,
  getSelectionOffsets,
} from './HighlightableText';

interface TextHighlightViewerProps {
  content: string;
  title?: string;
  instruction?: string;
  imageUrl?: string;
  storageKey?: string;
  onImageClick?: (url: string) => void;
  variant?: 'legacy' | 'classic';
  fontSizeClass?: string;
}

function loadSavedRanges(storageKey: string | undefined, maxLen: number): HighlightRange[] {
  if (!storageKey) return [];
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item: any) => typeof item?.start === 'number' && typeof item?.end === 'number'
    );
    return mergeRanges(valid, maxLen);
  } catch {
    return [];
  }
}

export default function TextHighlightViewer({
  content,
  title = 'Reading Passage',
  instruction,
  imageUrl,
  storageKey,
  onImageClick,
  variant = 'legacy',
  fontSizeClass = 'text-sm md:text-base',
}: TextHighlightViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const textContentRef = useRef<HTMLDivElement>(null);
  const floatingToolbarRef = useRef<HTMLDivElement>(null);
  const headerHighlightBtnRef = useRef<HTMLButtonElement>(null);
  const touchDetectTimerRef = useRef<number | null>(null);
  const pendingRangeRef = useRef<HighlightRange | null>(null);
  const toolbarInteractingRef = useRef(false);
  const lastTouchEndAtRef = useRef(0);
  const [toolbarPos, setToolbarPos] = useState<{ top: number; left: number } | null>(null);
  const [pendingRange, setPendingRange] = useState<HighlightRange | null>(null);
  const [highlights, setHighlights] = useState<HighlightRange[]>(() =>
    loadSavedRanges(storageKey, content ? content.length : 0)
  );

  const setPending = useCallback((range: HighlightRange | null) => {
    pendingRangeRef.current = range;
    setPendingRange(range);
  }, []);

  // Nạp lại danh sách highlight riêng khi chuyển Passage (storageKey hoặc content thay đổi)
  useEffect(() => {
    setHighlights(loadSavedRanges(storageKey, content ? content.length : 0));
    setToolbarPos(null);
    setPending(null);
  }, [storageKey, content, setPending]);

  // Đồng bộ lưu danh sách highlight vào localStorage theo từng Passage
  const updateHighlights = useCallback(
    (updater: (prev: HighlightRange[]) => HighlightRange[]) => {
      setHighlights((prev) => {
        const next = mergeRanges(updater(prev), content ? content.length : 0);
        if (storageKey) {
          try {
            if (next.length > 0) {
              localStorage.setItem(storageKey, JSON.stringify(next));
            } else {
              localStorage.removeItem(storageKey);
            }
          } catch {
            // ignore storage quota errors
          }
        }
        return next;
      });
    },
    [storageKey, content]
  );

  const getLiveSelectionOffsets = useCallback((): HighlightRange | null => {
    if (!textContentRef.current || !content) return null;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.toString().trim() || selection.rangeCount === 0) {
      return null;
    }
    return getSelectionOffsets(selection.getRangeAt(0), textContentRef.current, content.length);
  }, [content]);

  // Lắng nghe sự kiện bôi đen văn bản để hiển thị Floating Toolbar (chuột + cảm ứng iOS/Android)
  const detectTextSelection = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.toString().trim() || selection.rangeCount === 0) {
      setToolbarPos(null);
      setPending(null);
      return;
    }

    if (!containerRef.current || !textContentRef.current) return;

    const range = selection.getRangeAt(0);
    const offsets = getSelectionOffsets(range, textContentRef.current, content ? content.length : 0);

    if (offsets) {
      const rect = range.getBoundingClientRect();
      const containerRect = containerRef.current.getBoundingClientRect();
      const scrollTop = containerRef.current.scrollTop;
      const scrollLeft = containerRef.current.scrollLeft;

      setPending(offsets);
      setToolbarPos({
        top: Math.max(10, rect.top - containerRect.top + scrollTop - 44),
        left: Math.max(
          10,
          Math.min(
            containerRef.current.clientWidth - 190,
            rect.left - containerRect.left + scrollLeft + rect.width / 2 - 80
          )
        ),
      });
    } else {
      setToolbarPos(null);
      setPending(null);
    }
  }, [content, setPending]);

  const handleTouchEnd = () => {
    if (touchDetectTimerRef.current !== null) {
      window.clearTimeout(touchDetectTimerRef.current);
    }
    touchDetectTimerRef.current = window.setTimeout(() => {
      touchDetectTimerRef.current = null;
      if (!toolbarInteractingRef.current) {
        detectTextSelection();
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

  // Lắng nghe mouseup toàn cục (kể cả khi nhả chuột ngoài khung) và selectionchange có debounce 80ms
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
      detectTextSelection();
    };

    const handleSelectionChange = () => {
      if (toolbarInteractingRef.current) return;
      if (selectionTimerId !== null) {
        window.clearTimeout(selectionTimerId);
      }
      selectionTimerId = window.setTimeout(() => {
        selectionTimerId = null;
        if (toolbarInteractingRef.current) return;
        detectTextSelection();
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
  }, [detectTextSelection]);

  // Áp dụng Highlight vàng theo chỉ số ký tự (không phá vỡ chữ / không tạo khoảng trắng)
  const applyHighlight = useCallback(() => {
    const targetRange = pendingRangeRef.current ?? getLiveSelectionOffsets();
    if (!targetRange || !content) return;

    // Trim nhẹ khoảng trắng thừa ở hai đầu nếu người dùng kéo hơi quá
    let { start, end } = targetRange;
    while (start < end && /\s/.test(content[start])) start++;
    while (end > start && /\s/.test(content[end - 1])) end--;

    if (end > start) {
      updateHighlights((prev) => [...prev, { start, end }]);
    }

    window.getSelection()?.removeAllRanges();
    setToolbarPos(null);
    setPending(null);
  }, [content, getLiveSelectionOffsets, updateHighlights, setPending]);

  // Xóa một khoảng highlight cụ thể khi click vào vùng đánh dấu
  const removeHighlightAt = useCallback(
    (index: number) => {
      updateHighlights((prev) => prev.filter((_, i) => i !== index));
      setToolbarPos(null);
      setPending(null);
    },
    [updateHighlights, setPending]
  );

  // Xóa highlight ở vùng đang bôi đen
  const removeHighlightFromSelection = useCallback(() => {
    const targetRange = pendingRangeRef.current ?? getLiveSelectionOffsets();
    if (!targetRange) return;
    updateHighlights((prev) => subtractRange(prev, targetRange));
    window.getSelection()?.removeAllRanges();
    setToolbarPos(null);
    setPending(null);
  }, [getLiveSelectionOffsets, updateHighlights, setPending]);

  // Xóa toàn bộ highlight trong bài đọc hiện tại
  const clearAllHighlights = useCallback(() => {
    updateHighlights(() => []);
    setToolbarPos(null);
    setPending(null);
  }, [updateHighlights, setPending]);

  // Phím tắt Ctrl+H / Cmd+H để highlight nhanh (chỉ áp dụng cho vùng chọn trong textContentRef)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        const liveOffsets = getLiveSelectionOffsets();
        const sel = window.getSelection();
        const hasOtherLiveSelection =
          sel &&
          !sel.isCollapsed &&
          sel.toString().trim().length > 0 &&
          sel.rangeCount > 0 &&
          !liveOffsets;

        if (hasOtherLiveSelection) return;

        if (pendingRangeRef.current || liveOffsets) {
          e.preventDefault();
          applyHighlight();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [getLiveSelectionOffsets, applyHighlight]);

  // Render thuần bằng React từ chuỗi gốc + danh sách khoảng highlight đã gộp
  const renderedContent = useMemo(() => {
    if (!content) return null;
    if (highlights.length === 0) return content;

    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    highlights.forEach((range, idx) => {
      if (range.start > cursor) {
        nodes.push(
          <React.Fragment key={`txt-${cursor}`}>
            {content.slice(cursor, range.start)}
          </React.Fragment>
        );
      }
      nodes.push(
        <mark
          key={`hl-${range.start}-${range.end}`}
          onClick={(e) => {
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
              return;
            }
            e.stopPropagation();
            removeHighlightAt(idx);
          }}
          style={{ padding: 0, margin: 0 }}
          className="bg-yellow-200/90 text-inherit rounded-[2px] cursor-pointer transition-colors hover:bg-yellow-300"
          title="Nhấp để bỏ highlight"
        >
          {content.slice(range.start, range.end)}
        </mark>
      );
      cursor = range.end;
    });

    if (cursor < content.length) {
      nodes.push(
        <React.Fragment key={`txt-${cursor}`}>
          {content.slice(cursor)}
        </React.Fragment>
      );
    }

    return nodes;
  }, [content, highlights, removeHighlightAt]);

  const isClassic = variant === 'classic';

  return (
    <div
      className={
        isClassic
          ? 'relative flex flex-col h-full min-h-0 bg-white overflow-hidden'
          : 'relative flex flex-col h-full min-h-0 bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-sm'
      }
    >
      {/* Header thanh công cụ đọc bài */}
      <div
        className={
          isClassic
            ? 'px-4 md:px-5 py-2 bg-slate-50/80 border-b border-slate-200/70 flex items-center justify-between gap-2 flex-wrap shrink-0 sticky top-0 z-20'
            : 'px-4 md:px-5 py-2.5 md:py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap shrink-0 sticky top-0 z-20'
        }
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base shrink-0">📖</span>
          <span className="text-xs font-black uppercase text-slate-800 tracking-wider line-clamp-1">{title}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {pendingRange && (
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
              className="text-xs font-black px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-900 rounded-xl shadow-sm transition-all cursor-pointer flex items-center gap-1"
              title="Highlight đoạn văn bản đã bôi đen (Ctrl+H)"
            >
              <span>🖍️ Highlight đoạn đã chọn</span>
            </button>
          )}
          {highlights.length > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 bg-yellow-100 text-yellow-800 rounded-lg border border-yellow-200">
              🖍️ {highlights.length} điểm highlight
            </span>
          )}
          {highlights.length > 0 && (
            <button
              type="button"
              onClick={clearAllHighlights}
              className="text-[10px] font-bold text-slate-500 hover:text-rose-600 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
              title="Xóa tất cả điểm đánh dấu của bài đọc này"
            >
              Xóa tất cả
            </button>
          )}
          <span className="hidden sm:inline text-[10px] text-slate-400 font-medium">Bôi đen chữ để Highlight</span>
        </div>
      </div>

      {/* Nội dung bài đọc và Floating Toolbar */}
      <div
        ref={containerRef}
        onTouchEnd={handleTouchEnd}
        className={
          isClassic
            ? `relative flex-1 min-h-0 p-5 md:p-7 pb-20 overflow-y-auto custom-scrollbar select-text text-slate-800 leading-relaxed font-sans ${fontSizeClass}`
            : `relative flex-1 min-h-0 p-6 md:p-8 overflow-y-auto custom-scrollbar select-text text-slate-800 leading-relaxed font-serif ${fontSizeClass}`
        }
      >
        {/* Floating Toolbar khi bôi đen */}
        {toolbarPos && (
          <div
            ref={floatingToolbarRef}
            style={{ top: `${toolbarPos.top}px`, left: `${toolbarPos.left}px` }}
            className="absolute z-30 flex items-center gap-1 bg-slate-900 text-white px-2 py-1.5 rounded-xl shadow-xl border border-slate-700 animate-[fadeIn_0.15s_ease-out]"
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
              className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-yellow-400 text-slate-900 rounded-lg hover:bg-yellow-300 transition-transform active:scale-95 cursor-pointer shadow-sm"
              title="Highlight vàng (Ctrl+H)"
            >
              <span>🖍️</span>
              <span>Highlight</span>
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
                removeHighlightFromSelection();
              }}
              onTouchCancel={() => {
                toolbarInteractingRef.current = false;
              }}
              onClick={() => {
                if (Date.now() - lastTouchEndAtRef.current < 400) return;
                removeHighlightFromSelection();
              }}
              className="flex items-center gap-1 px-2 py-1 text-xs font-bold text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="Bỏ highlight đoạn này"
            >
              <span>🧹</span>
              <span>Xóa</span>
            </button>
          </div>
        )}

        {/* Hướng dẫn, tiêu đề & Hình ảnh minh họa (Map / Diagram) */}
        {instruction && (
          <div className="text-xs md:text-sm text-slate-500 font-sans font-medium italic pb-2 mb-3 border-b border-slate-100">
            {instruction}
          </div>
        )}

        {title && (
          <h2 className="text-base md:text-xl font-bold font-sans text-slate-900 tracking-tight mb-4">
            {title}
          </h2>
        )}

        {imageUrl && (
          <div className="my-4 p-3 bg-slate-50 border border-slate-200/90 rounded-2xl flex flex-col items-center">
            <img
              src={normalizeImageUrl(imageUrl)}
              alt="Passage Diagram / Map"
              className="max-h-80 w-auto rounded-xl object-contain shadow-xs cursor-zoom-in hover:opacity-95 transition-opacity bg-slate-100"
              onClick={() => onImageClick?.(normalizeImageUrl(imageUrl))}
              onError={(e) => {
                const img = e.currentTarget;
                const driveId = getGoogleDriveFileId(imageUrl);
                if (driveId && !img.dataset.fallbackTried) {
                  img.dataset.fallbackTried = 'true';
                  img.src = `https://drive.google.com/thumbnail?id=${driveId}&sz=w1600`;
                }
              }}
            />
            <button
              type="button"
              onClick={() => onImageClick?.(normalizeImageUrl(imageUrl))}
              className="mt-2 text-[11px] font-sans font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
            >
              <span>🔍</span>
              <span>Nhấp để phóng to bản đồ / hình ảnh</span>
            </button>
          </div>
        )}

        {/* Nội dung văn bản thuần (chỉ chứa text gốc + <mark> để chỉ số ký tự luôn chính xác 100%) */}
        {content ? (
          <div ref={textContentRef} className="whitespace-pre-line">
            {renderedContent}
          </div>
        ) : (
          <div className="text-slate-400 italic text-center py-12">
            (Chưa có nội dung văn bản bài đọc cho phần này)
          </div>
        )}
      </div>
    </div>
  );
}
