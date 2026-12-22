import React, { useMemo, useRef, useCallback } from 'react';
import { Group, Rect, Text } from 'react-konva';
import Konva from 'konva';
import type { Card } from '../../types/board';
import { CARD_COLORS } from '../../types/board';
import { useBoardStore } from '../../store/boardStore';

interface StickyCardProps {
  card: Card;
  isSelected: boolean;
  isEditing: boolean;
  isConnecting: boolean;
  isConnectingSource: boolean;
  onSelect: (id: string, e: Konva.KonvaEventObject<MouseEvent>) => void;
  onDragStart: (id: string) => void;
  onDragEnd: (id: string, x: number, y: number) => void;
  onDoubleClick: (id: string) => void;
}

const CORNER_RADIUS = 14;
const INK = '#1d1a2f';
const HALO = '#ffd84d';
const FONT = "'Nunito Variable', Nunito, system-ui, sans-serif";
const CARD_PADDING = 14;
const EYEBROW_FONT_SIZE = 9.5;
const TITLE_FONT_SIZE = 15;
const BODY_FONT_SIZE = 11.5;
const TITLE_LINE_HEIGHT = 1.3;
const BODY_LINE_HEIGHT = 1.5;

// Fixed card height — all cards render at this height regardless of content
const FIXED_CARD_HEIGHT = 140;

// Maximum lines for text truncation
const MAX_TITLE_LINES = 2;
const MAX_BODY_LINES = 3;

export const StickyCard: React.FC<StickyCardProps> = ({
  card,
  isSelected,
  isEditing,
  isConnecting,
  isConnectingSource,
  onSelect,
  onDragStart,
  onDragEnd,
  onDoubleClick,
}) => {
  const groupRef = useRef<Konva.Group>(null);
  const lastDragPos = useRef({ x: card.x, y: card.y });
  const colors = CARD_COLORS[card.color];

  const displayTitle = card.title || 'Double-click to edit';
  const displayBody = card.body || '';
  const displayEyebrow = card.eyebrow || '';

  // Use fixed card height
  const cardHeight = FIXED_CARD_HEIGHT;

  // Build text Y positions
  let textY = CARD_PADDING;
  const eyebrowY = textY;
  if (displayEyebrow) {
    textY += EYEBROW_FONT_SIZE * 1.2 + 6;
  }
  const titleY = textY;
  const availableW = Math.max(20, card.width - CARD_PADDING * 2);

  // Capped title height (max 2 lines)
  const titleMaxH = MAX_TITLE_LINES * TITLE_FONT_SIZE * TITLE_LINE_HEIGHT;
  const bodyY = titleY + titleMaxH + 8;

  // Available height for body text (remaining space within fixed card)
  const bodyMaxH = Math.max(0, cardHeight - bodyY - CARD_PADDING);

  // Check if content might be truncated (rough heuristic)
  const isTruncated = useMemo(() => {
    const titleCharsPerLine = Math.max(1, Math.floor(availableW / (TITLE_FONT_SIZE * 0.52)));
    const titleLines = Math.ceil(displayTitle.length / titleCharsPerLine);

    if (titleLines > MAX_TITLE_LINES) return true;

    if (displayBody) {
      const bodyCharsPerLine = Math.max(1, Math.floor(availableW / (BODY_FONT_SIZE * 0.48)));
      const bodyLines = Math.ceil(displayBody.length / bodyCharsPerLine);
      if (bodyLines > MAX_BODY_LINES) return true;
    }

    return false;
  }, [displayTitle, displayBody, availableW]);

  // Hover: straighten and lift slightly. The hard ink shadow stays fixed (Direction C).
  const handleMouseEnter = useCallback(() => {
    const layer = groupRef.current?.getLayer();
    if (groupRef.current) {
      groupRef.current.to({
        rotation: 0,
        scaleX: 1.035,
        scaleY: 1.035,
        duration: 0.2,
        easing: Konva.Easings.EaseOut,
        onUpdate: () => layer?.batchDraw(),
      });
    }
  }, []);

  const handleMouseLeave = useCallback(() => {
    const layer = groupRef.current?.getLayer();
    if (groupRef.current) {
      groupRef.current.to({
        rotation: card.rotation,
        scaleX: 1,
        scaleY: 1,
        duration: 0.2,
        easing: Konva.Easings.EaseOut,
        onUpdate: () => layer?.batchDraw(),
      });
    }
  }, [card.rotation]);

  const handleDragStart = useCallback(() => {
    lastDragPos.current = { x: card.x, y: card.y };
    onDragStart(card.id);
    const layer = groupRef.current?.getLayer();
    if (groupRef.current) {
      groupRef.current.to({
        rotation: 0,
        scaleX: 1.05,
        scaleY: 1.05,
        duration: 0.15,
        easing: Konva.Easings.EaseOut,
        onUpdate: () => layer?.batchDraw(),
      });
    }
  }, [card.id, card.x, card.y, onDragStart]);

  const handleDragMove = useCallback((e: Konva.KonvaEventObject<DragEvent>) => {
    const node = e.target;
    const store = useBoardStore.getState();
    if (store.selectedIds.includes(card.id) && store.selectedIds.length > 1) {
      const dx = node.x() - lastDragPos.current.x;
      const dy = node.y() - lastDragPos.current.y;
      lastDragPos.current = { x: node.x(), y: node.y() };
      const otherIds = store.selectedIds.filter(id => id !== card.id);
      store.moveMultipleItems(dx, dy, otherIds);
    }
  }, [card.id]);

  const handleDragEnd = useCallback(
    (e: Konva.KonvaEventObject<DragEvent>) => {
      const node = e.target;
      onDragEnd(card.id, node.x(), node.y());
      handleMouseLeave();
    },
    [card.id, onDragEnd, handleMouseLeave]
  );

  return (
    <Group
      ref={groupRef}
      id={card.id}
      x={card.x}
      y={card.y}
      rotation={card.rotation}
      draggable={!isEditing}
      onClick={(e) => onSelect(card.id, e)}
      onTap={(e) => onSelect(card.id, e as unknown as Konva.KonvaEventObject<MouseEvent>)}
      onDblClick={() => onDoubleClick(card.id)}
      onDblTap={() => onDoubleClick(card.id)}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onContextMenu={(e) => {
        e.evt.preventDefault();
        window.dispatchEvent(
          new CustomEvent('canvas-context-menu', {
            detail: {
              clientX: e.evt.clientX,
              clientY: e.evt.clientY,
              targetId: card.id,
            },
          })
        );
      }}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
    >
      {/* Selection halo */}
      {isSelected && (
        <Rect
          x={-5}
          y={-5}
          width={card.width + 10}
          height={cardHeight + 10}
          cornerRadius={CORNER_RADIUS + 5}
          fill={HALO}
          listening={false}
        />
      )}

      {/* Hard offset shadow, no blur */}
      <Rect
        x={3}
        y={3}
        width={card.width}
        height={cardHeight}
        cornerRadius={CORNER_RADIUS}
        fill={INK}
        listening={false}
      />

      {/* Card body — clipped so text can't overflow */}
      <Group clipX={0} clipY={0} clipWidth={card.width} clipHeight={cardHeight}>
        <Rect
          width={card.width}
          height={cardHeight}
          fill={colors.bg}
          cornerRadius={CORNER_RADIUS}
        />

        {/* Eyebrow (source tag) */}
        {displayEyebrow && (
          <Text
            x={CARD_PADDING}
            y={eyebrowY}
            width={card.width - CARD_PADDING * 2}
            text={displayEyebrow.toUpperCase()}
            fontFamily={FONT}
            fontSize={EYEBROW_FONT_SIZE}
            fontStyle="800"
            letterSpacing={0.8}
            fill={colors.eyebrow}
            wrap="word"
            ellipsis={true}
            height={EYEBROW_FONT_SIZE * 1.2}
            listening={false}
          />
        )}

        {/* Title — capped at MAX_TITLE_LINES */}
        <Text
          x={CARD_PADDING}
          y={titleY}
          width={card.width - CARD_PADDING * 2}
          height={titleMaxH}
          text={displayTitle}
          fontFamily={FONT}
          fontSize={TITLE_FONT_SIZE}
          fontStyle={card.title ? '700' : '500'}
          lineHeight={TITLE_LINE_HEIGHT}
          fill={card.title ? INK : 'rgba(29, 26, 47, 0.5)'}
          wrap="word"
          ellipsis={true}
          listening={false}
        />

        {/* Body text — capped to fit remaining space */}
        {displayBody && bodyMaxH > 0 && (
          <Text
            x={CARD_PADDING}
            y={bodyY}
            width={card.width - CARD_PADDING * 2}
            height={bodyMaxH}
            text={displayBody}
            fontFamily={FONT}
            fontSize={BODY_FONT_SIZE}
            fontStyle="500"
            lineHeight={BODY_LINE_HEIGHT}
            fill="rgba(29, 26, 47, 0.8)"
            wrap="word"
            ellipsis={true}
            listening={false}
          />
        )}

        {/* Truncation fade at bottom */}
        {isTruncated && (
          <Rect
            x={0}
            y={cardHeight - 22}
            width={card.width}
            height={22}
            fillLinearGradientStartPoint={{ x: 0, y: 0 }}
            fillLinearGradientEndPoint={{ x: 0, y: 22 }}
            fillLinearGradientColorStops={[0, `${colors.bg}00`, 0.6, `${colors.bg}cc`, 1, colors.bg]}
            cornerRadius={[0, 0, CORNER_RADIUS, CORNER_RADIUS]}
            listening={false}
          />
        )}
      </Group>

      {/* Ink outline (drawn outside the clip so the full stroke shows) */}
      <Rect
        width={card.width}
        height={cardHeight}
        cornerRadius={CORNER_RADIUS}
        stroke={colors.border}
        strokeWidth={isSelected ? 3 : 2}
        listening={false}
      />

      {/* Connecting source indicator */}
      {isConnectingSource && (
        <Rect
          x={-6}
          y={-6}
          width={card.width + 12}
          height={cardHeight + 12}
          cornerRadius={CORNER_RADIUS + 6}
          stroke="#ff5c39"
          strokeWidth={2.5}
          dash={[8, 4]}
          listening={false}
        />
      )}

      {/* Connector mode hover hint */}
      {isConnecting && !isConnectingSource && (
        <Rect
          width={card.width}
          height={cardHeight}
          cornerRadius={CORNER_RADIUS}
          fill="rgba(29, 26, 47, 0.06)"
          listening={false}
        />
      )}
    </Group>
  );
};

