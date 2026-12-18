import { dimensions, referenceHeights, type Dimension } from './types.ts';

// 这些区间只影响提示。取值精度始终由 dimensions 控制。
export const heightBands = [
  { from: 35, to: 46, label: '茶几' },
  { from: referenceHeights.side, to: referenceHeights.dining - 1, label: '边几' },
  { from: 71, to: 76, label: '餐桌' },
  { from: referenceHeights.bar, to: dimensions.legHeight[2], label: '高桌' },
];

export function guideFor(field: Dimension, value: number): string {
  switch (field) {
    case 'legHeight': return heightBands.find(band => value >= band.from && value <= band.to)?.label ?? '';
    case 'tableLength': return value <= 100 ? '紧凑' : value >= 160 ? '宽敞' : '';
    case 'tableWidth': return value <= 50 ? '窄' : value >= 85 ? '宽' : '';
    case 'tableThickness': return value <= 3 ? '轻薄' : value >= 5 ? '厚重' : '';
    case 'roundedCorners': return value <= 15 ? '硬朗' : value >= 70 ? '圆润' : '柔和';
    case 'legWidth': return value <= 3 ? '纤细' : value >= 7 ? '粗壮' : '';
    case 'legMinWidth': return '';
    case 'legTiltAngle': return value === 0 ? '直立' : value <= 10 ? '微倾' : '外张';
  }
}

export function sliderPosition(field: Dimension, value: number) {
  const [, min, max] = dimensions[field];
  return (value - min) / (max - min);
}

export function sliderValue(field: Dimension, fraction: number) {
  const [, min, max, step] = dimensions[field];
  const ticks = Math.round((max - min) / step);
  const nearest = Math.round(Math.max(0, Math.min(1, fraction)) * ticks + 1e-9);
  // 最小步长为 0.1，避免浮点尾数进入界面、设计记录和 AI 请求。
  return Number((min + nearest * step).toFixed(1));
}
