import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { TableParameters } from '../types';
import { estimate } from '../pricing.ts';

// 已保存设计接口
interface SavedDesign {
  id: string;
  name: string;
  description?: string;
  parameters: TableParameters;
  createdAt: string;
  updatedAt: string;
}

// 桌子状态接口
interface TableState {
  parameters: TableParameters;
  savedDesigns: SavedDesign[];
  updateParameter: <K extends keyof TableParameters>(parameter: K, value: TableParameters[K]) => void;
  applyDesign: (updates: Partial<TableParameters>) => void;
  calculatePrice: () => number;
  saveDesign: (name: string, description?: string) => SavedDesign;
  loadDesign: (id: string) => void;
  deleteDesign: (id: string) => void;
}

// 默认值
const defaultParameters: TableParameters = {
  tableWidth: 60,  // 60cm 宽
  tableLength: 120, // 120cm 长
  legHeight: 75,    // 75cm 高
  legWidth: 4,      // 4cm 宽
  legMinWidth: 2,   // 2cm 底部宽度
  legTiltAngle: 0,  // 默认0度倾斜角度
  tableThickness: 3, // 3cm 厚
  roundedCorners: 5, // 默认5%圆角
  material: 'stainless_steel',
  plasticColor: '#2C2C2C'  // 默认黑色
};

// 创建存储
export const useTableStore = create<TableState>()(
  persist(
    (set, get) => ({
      parameters: { ...defaultParameters },
      savedDesigns: [],
      
      // 更新参数
      updateParameter: (parameter, value) => {
        set((state) => ({
          parameters: {
            ...state.parameters,
            [parameter]: value
          }
        }));
      },
      
      // 同一次设计中的材质、颜色和尺寸一起更新。
      applyDesign: (updates) => set((state) => ({
        parameters: { ...state.parameters, ...updates },
      })),

      calculatePrice: () => estimate(get().parameters).total,

      // 保存设计
      saveDesign: (name, description = '') => {
        const { parameters, savedDesigns } = get();
        const now = new Date().toISOString();
        
        const newDesign: SavedDesign = {
          id: Date.now().toString(),
          name,
          description,
          parameters: { ...parameters },
          createdAt: now,
          updatedAt: now
        };
        
        set({ savedDesigns: [...savedDesigns, newDesign] });
        return newDesign;
      },
      
      // 加载设计
      loadDesign: (id) => {
        const { savedDesigns } = get();
        const design = savedDesigns.find(d => d.id === id);
        
        if (design) {
          set({ parameters: { ...design.parameters } });
        }
      },
      
      // 删除设计
      deleteDesign: (id) => {
        const { savedDesigns } = get();
        set({ savedDesigns: savedDesigns.filter(d => d.id !== id) });
      }
    }),
    {
      name: 'table-design-storage', // localStorage的键名
      partialize: (state) => ({ savedDesigns: state.savedDesigns }), // 只持久化已保存的设计
    }
  )
); 