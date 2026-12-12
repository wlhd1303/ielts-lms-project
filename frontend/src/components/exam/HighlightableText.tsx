import React, { useMemo } from 'react';

export interface HighlightRange {
  start: number;
  end: number;
}

// Gộp các khoảng highlight trùng hoặc liền kề nhau để không bao giờ tạo thẻ <mark> lồng/vụn
export function mergeRanges(ranges: HighlightRange[], maxLen: number): HighlightRange[] {
  const valid = ranges
    .map((r) => ({
      start: Math.max(0, Math.min(maxLen, r.start)),
      end: Math.max(0, Math.min(maxLen, r.end)),
    }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (valid.length === 0) return [];

  const merged: HighlightRange[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = valid[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

// Xóa/cắt bỏ một khoảng highlight khỏi danh sách hiện có
export function subtractRange(ranges: HighlightRange[], cut: HighlightRange): HighlightRange[] {
  const result: HighlightRange[] = [];
  for (const r of ranges) {
    if (r.end <= cut.start || r.start >= cut.end) {
      result.push(r);
    } else {
      if (r.start < cut.start) {
        result.push({ start: r.start, end: cut.start });
      }
      if (r.end > cut.end) {
        result.push({ start: cut.end, end: r.end });
      }
    }
  }
  return result;
}

// Đọc vị trí ký tự [start, end] của Selection Range so với container text gốc
export function getSelectionOffsets(range: Range, root: HTMLElement, textLen: number): HighlightRange | null {
  if (!range || range.collapsed) return null;
  if (!range.intersectsNode(root)) return null;

  const preRange = document.createRange();
  preRange.selectNodeContents(root);
  if (root.contains(range.startContainer)) {
    preRange.setEnd(range.startContainer, range.startOffset);
  } else {
    preRange.setEnd(root, 0);
  }
  const start = preRange.toString().length;

  const endRange = document.createRange();
  endRange.selectNodeContents(root);
  if (root.contains(range.endContainer)) {
    endRange.setEnd(range.endContainer, range.endOffset);
  }
  const end = Math.min(textLen, endRange.toString().length);

  if (end <= start) return null;
  return { start, end };
}

interface HighlightableTextProps {
  itemId: string;
  text: string;
  ranges?: HighlightRange[];
  onRemoveRange: (itemId: string, index: number) => void;
  className?: string;
}

export default function HighlightableText({
  itemId,
  text,
  ranges = [],
  onRemoveRange,
  className = '',
}: HighlightableTextProps) {
  const safeRanges = useMemo(() => mergeRanges(ranges, text.length), [ranges, text.length]);

  const rendered = useMemo(() => {
    if (!text) return null;
    if (safeRanges.length === 0) return text;

    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    safeRanges.forEach((range, idx) => {
      if (range.start > cursor) {
        nodes.push(
          <React.Fragment key={`txt-${cursor}`}>
            {text.slice(cursor, range.start)}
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
            e.preventDefault();
            e.stopPropagation();
            onRemoveRange(itemId, idx);
          }}
          style={{ padding: 0, margin: 0 }}
          className="bg-amber-300/90 text-inherit rounded-[2px] cursor-pointer transition-colors hover:bg-amber-400"
          title="Nhấp để bỏ highlight"
        >
          {text.slice(range.start, range.end)}
        </mark>
      );
      cursor = range.end;
    });

    if (cursor < text.length) {
      nodes.push(
        <React.Fragment key={`txt-${cursor}`}>
          {text.slice(cursor)}
        </React.Fragment>
      );
    }

    return nodes;
  }, [text, safeRanges, itemId, onRemoveRange]);

  return (
    <span data-hl-item-id={itemId} className={className}>
      {rendered}
    </span>
  );
}
