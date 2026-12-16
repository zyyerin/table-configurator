export const dimensions = {
  tableWidth: ['桌子宽度', 40, 120, 1, 'cm'],
  tableLength: ['桌子长度', 80, 200, 1, 'cm'],
  legHeight: ['桌腿高度', 60, 90, 1, 'cm'],
  legWidth: ['桌腿宽度', 2, 10, 1, 'cm'],
  legMinWidth: ['桌腿底部宽度', 1, 8, 0.5, 'cm'],
  legTiltAngle: ['桌腿倾斜角度', 0, 30, 1, '°'],
  tableThickness: ['桌面厚度', 2, 8, 0.1, 'cm'],
  roundedCorners: ['桌面圆角', 5, 95, 1, '%'],
} as const;

export const materials = {
  titanium: '钛金属',
  bronze: '青铜',
  plastic: '塑料',
  stainless_steel: '不锈钢',
};

export type Dimension = keyof typeof dimensions;
export type TableParameters = Record<Dimension, number> & {
  material: keyof typeof materials;
  plasticColor: string;
};

export interface DesignMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface DesignResponse {
  reply: string;
  updates: Partial<TableParameters>;
}

export const promptLimit = 600;
export const historyLimit = 6;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const has = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);

export function isTablePatch(value: unknown): value is Partial<TableParameters> {
  if (!isObject(value)) return false;
  return Object.entries(value).every(([key, v]) => {
    if (key === 'material') return typeof v === 'string' && has(materials, v);
    if (key === 'plasticColor') return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    if (!has(dimensions, key) || typeof v !== 'number' || !Number.isFinite(v)) return false;
    const [, min, max, step] = dimensions[key as Dimension];
    return v >= min && v <= max && Math.abs(v / step - Math.round(v / step)) < 1e-6;
  });
}

export function isTable(value: unknown): value is TableParameters {
  return isTablePatch(value) && Object.keys(value).length === Object.keys(dimensions).length + 2;
}

export function isDesign(value: unknown): value is DesignResponse {
  return isObject(value) && typeof value.reply === 'string' && !!value.reply.trim()
    && value.reply.length <= promptLimit && isTablePatch(value.updates);
}
