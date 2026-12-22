import React, { useRef, useEffect, useCallback } from 'react';
import { Group, Rect, Text, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { Cluster } from '../../types/board';
import { CLUSTER_COLORS } from '../../types/board';
import { useBoardStore } from '../../store/boardStore';

const INK = '#1d1a2f';
const HALO = '#ffd84d';
const FONT = "'Nunito Variable', Nunito, system-ui, sans-serif";

interface ClusterLabelProps {
  cluster: Cluster;
  isSelected: boolean;
  onSelect: (id: string, e: Konva.KonvaEventObject<MouseEvent>) => void;
  onDragStart: (id: string) => void;
  onDragEnd: (id: string, x: number, y: number) => void;
  onTransformEnd: (id: string, width: number, height: number, x: number, y: number) => void;
  onDoubleClick: (id: string) => void;
}

export const ClusterLabel: React.FC<ClusterLabelProps> = ({
  cluster,
  isSelected,
  onSelect,
  onDragStart,
  onDragEnd,
  onTransformEnd,
  onDoubleClick,
}) => {
  const groupRef = useRef<Konva.Group>(null);
  const rectRef = useRef<Konva.Rect>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const dragStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const { addCardToCluster } = useBoardStore();

  const theme = CLUSTER_COLORS[cluster.color || 'slate'] || CLUSTER_COLORS.slate;

  // Attach transformer to background rect when selected
  useEffect(() => {
    if (isSelected && trRef.current && rectRef.current) {
      trRef.current.nodes([rectRef.current]);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [isSelected, cluster.width, cluster.height]);

  const handleTransformEnd = useCallback(() => {
    const rect = rectRef.current;
    const group = groupRef.current;
    if (!rect || !group) return;

    const scaleX = rect.scaleX();
    const scaleY = rect.scaleY();
    const rectX = rect.x();
    const rectY = rect.y();

    // Reset scales
    rect.scaleX(1);
    rect.scaleY(1);
    rect.x(0);
    rect.y(0);

    const newWidth = Math.max(100, Math.round(cluster.width * scaleX));
    const newHeight = Math.max(80, Math.round(cluster.height * scaleY));
    const newX = group.x() + rectX;
    const newY = group.y() + rectY;

    group.position({ x: newX, y: newY });
    onTransformEnd(cluster.id, newWidth, newHeight, newX, newY);
  }, [cluster.id, cluster.width, cluster.height, onTransformEnd]);

  const handleContextMenu = (e: Konva.KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault();
    e.cancelBubble = true;
    window.dispatchEvent(
      new CustomEvent('canvas-context-menu', {
        detail: {
          clientX: e.evt.clientX,
          clientY: e.evt.clientY,
          targetId: cluster.id,
        },
      })
    );
  };

  const handleAddCardClick = (e: Konva.KonvaEventObject<any>) => {
    e.cancelBubble = true;
    addCardToCluster(cluster.id);
  };

  const badgeText = cluster.label;
  const badgeWidth = Math.max(90, Math.min(260, badgeText.length * 7.6 + 48));
  const plusFill = theme.text === '#ffffff' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(29, 26, 47, 0.12)';

  return (
    <>
      <Group
        ref={groupRef}
        x={cluster.x}
        y={cluster.y}
        draggable
        name="cluster"
        id={cluster.id}
        onClick={(e) => onSelect(cluster.id, e)}
        onTap={(e) => onSelect(cluster.id, e as any)}
        onDblClick={(e) => {
          e.cancelBubble = true;
          onDoubleClick(cluster.id);
        }}
        onDblTap={(e) => {
          e.cancelBubble = true;
          onDoubleClick(cluster.id);
        }}
        onContextMenu={handleContextMenu}
        onDragStart={(e) => {
          if (e.target !== groupRef.current) return;
          dragStartPos.current = { x: groupRef.current.x(), y: groupRef.current.y() };
          onDragStart(cluster.id);
        }}
        onDragMove={(e) => {
          if (e.target !== groupRef.current) return;
          const currentX = groupRef.current.x();
          const currentY = groupRef.current.y();
          const dx = currentX - dragStartPos.current.x;
          const dy = currentY - dragStartPos.current.y;
          if (dx !== 0 || dy !== 0) {
            useBoardStore.getState().moveMultipleItems(dx, dy, [cluster.id]);
            dragStartPos.current = { x: currentX, y: currentY };
          }
        }}
        onDragEnd={(e) => {
          if (e.target !== groupRef.current) return;
          const newX = groupRef.current.x();
          const newY = groupRef.current.y();
          onDragEnd(cluster.id, newX, newY);
        }}
      >
        {/* Selection halo */}
        {isSelected && (
          <Rect
            x={-5}
            y={-5}
            width={cluster.width + 10}
            height={cluster.height + 10}
            cornerRadius={27}
            stroke={HALO}
            strokeWidth={6}
            listening={false}
          />
        )}

        {/* Main Cluster Container Box */}
        <Rect
          ref={rectRef}
          x={0}
          y={0}
          width={cluster.width}
          height={cluster.height}
          fill={theme.bg}
          stroke={theme.border}
          strokeWidth={isSelected ? 3 : 2}
          cornerRadius={22}
          name="cluster-bg"
        />

        {/* Top Header Badge Pill */}
        <Group x={14} y={-14}>
          <Rect
            width={badgeWidth}
            height={28}
            fill={theme.badgeBg}
            stroke={INK}
            strokeWidth={2}
            cornerRadius={14}
            shadowColor={INK}
            shadowOffsetX={2}
            shadowOffsetY={2}
            shadowBlur={0}
            shadowOpacity={1}
          />

          <Text
            x={12}
            y={7.5}
            text={badgeText}
            fontFamily={FONT}
            fontSize={12.5}
            fontStyle="800"
            fill={theme.text}
            listening={false}
            width={badgeWidth - 36}
            ellipsis={true}
            wrap="none"
          />

          {/* Quick "+ Card" button inside badge */}
          <Group
            x={badgeWidth - 24}
            y={6}
            onClick={handleAddCardClick}
            onTap={handleAddCardClick}
          >
            <Rect
              width={16}
              height={16}
              fill={plusFill}
              cornerRadius={8}
            />
            <Text
              x={3.5}
              y={1.5}
              text="+"
              fontFamily={FONT}
              fontSize={13}
              fontStyle="800"
              fill={theme.text}
              listening={false}
            />
          </Group>
        </Group>
      </Group>

      {/* Konva Transformer handle overlay when selected */}
      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          flipEnabled={false}
          keepRatio={false}
          enabledAnchors={[
            'top-left', 'top-center', 'top-right',
            'middle-right', 'middle-left',
            'bottom-left', 'bottom-center', 'bottom-right',
          ]}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 100 || newBox.height < 80) {
              return oldBox;
            }
            return newBox;
          }}
          anchorSize={9}
          anchorCornerRadius={3}
          anchorStroke={INK}
          anchorFill={HALO}
          anchorStrokeWidth={2}
          borderEnabled={false}
          onTransformEnd={handleTransformEnd}
        />
      )}
    </>
  );
};
