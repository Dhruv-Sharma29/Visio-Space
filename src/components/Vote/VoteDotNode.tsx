import React from 'react';
import { Circle, Group, Text } from 'react-konva';
import type Konva from 'konva';
import type { VoteDot } from '../../types/board';
import { VOTE_COLORS } from '../../types/board';

interface Props { dot: VoteDot; count: number; isSelected: boolean; onSelect: (id: string, e: Konva.KonvaEventObject<MouseEvent>) => void; onMove: (id: string, x: number, y: number) => void; }
export const VoteDotNode: React.FC<Props> = ({ dot, count, isSelected, onSelect, onMove }) => <Group x={dot.x} y={dot.y} draggable onClick={e => onSelect(dot.id, e)} onTap={e => onSelect(dot.id, e as unknown as Konva.KonvaEventObject<MouseEvent>)} onDragEnd={e => onMove(dot.id, e.target.x(), e.target.y())}>
  {isSelected && <Circle radius={15} fill="#ffd84d" listening={false} />}
  <Circle radius={10} fill={VOTE_COLORS[dot.color]} stroke="#1d1a2f" strokeWidth={isSelected ? 3 : 2} shadowColor="#1d1a2f" shadowOffsetX={2} shadowOffsetY={2} shadowBlur={0} shadowOpacity={1} />
  {count > 1 && <Text x={14} y={-7} text={String(count)} fontSize={12} fontFamily="'Nunito Variable', Nunito, system-ui, sans-serif" fontStyle="800" fill="#1d1a2f" />}
</Group>;
