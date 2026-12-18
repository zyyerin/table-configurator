import type { Dimension, TableParameters } from './types.ts';

type Material = TableParameters['material'];
const basePrice = 10000;
const minimumPrice = 5000;
const multipliers: Record<Material, number> = {
  titanium: 1.8, bronze: 1.5, plastic: 0.8, stainless_steel: 1.2,
};

// [基准值，每单位价格（元）]。倾角和圆角按完整加工量计价。
const rates: Record<Dimension, [number, number]> = {
  tableLength: [120, 150],
  tableWidth: [60, 200],
  legHeight: [75, 100],
  tableThickness: [3, 500],
  roundedCorners: [0, 30],
  legWidth: [4, 200],
  legMinWidth: [2, 150],
  legTiltAngle: [0, 50],
};

export function materialPrice(subtotal: number, material: Material) {
  const multiplier = multipliers[material];
  const adjusted = Math.round(subtotal * multiplier);
  const total = Math.max(minimumPrice, adjusted);
  return { multiplier, adjustment: adjusted - subtotal, minimumAdjustment: total - adjusted, total };
}

export function estimate(parameters: TableParameters) {
  const lines = (Object.keys(rates) as Dimension[]).map(key => {
    const [baseline, rate] = rates[key];
    const value = key === 'legTiltAngle' ? Math.abs(parameters[key]) : parameters[key];
    // 所有合法步长产生整元金额，去除小数厚度计算中的浮点误差。
    return { key, baseline, value, rate, amount: Math.round((value - baseline) * rate) };
  });
  const subtotal = lines.reduce((sum, line) => sum + line.amount, basePrice);
  return {
    basePrice, minimumPrice, lines, subtotal, material: parameters.material,
    ...materialPrice(subtotal, parameters.material),
  };
}

const cny = new Intl.NumberFormat('zh-CN', {
  style: 'currency', currency: 'CNY', minimumFractionDigits: 0, maximumFractionDigits: 0,
});
export const yuan = (amount: number) => cny.format(amount);
export const signedYuan = (amount: number) => (amount > 0 ? '+' : '') + yuan(amount);
