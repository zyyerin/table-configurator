import type { TableParameters } from './types';

export interface TablePreset {
  id: string;
  name: string;
  englishName: string;
  thumbnail: string;
  parameters: TableParameters;
}

export const presets: TablePreset[] = [
  {
    id: 'liquid-metal', name: '流银', englishName: 'Liquid Metal', thumbnail: 'liquid-metal.webp',
    parameters: {
      material: 'stainless_steel', plasticColor: '#2C2C2C',
      tableLength: 150, tableWidth: 75, legHeight: 74, tableThickness: 2.5,
      legWidth: 3, legMinWidth: 2, legTiltAngle: 0, roundedCorners: 80,
    },
  },
  {
    id: 'blue-pop', name: '波普蓝', englishName: 'Blue Pop', thumbnail: 'blue-pop.webp',
    parameters: {
      material: 'plastic', plasticColor: '#0055FF',
      tableLength: 120, tableWidth: 70, legHeight: 73, tableThickness: 6,
      legWidth: 7, legMinWidth: 5, legTiltAngle: 0, roundedCorners: 55,
    },
  },
  {
    id: 'bronze-classic', name: '古典青铜', englishName: 'Bronze Classic', thumbnail: 'bronze-classic.webp',
    parameters: {
      material: 'bronze', plasticColor: '#2C2C2C',
      tableLength: 180, tableWidth: 85, legHeight: 76, tableThickness: 5,
      legWidth: 8, legMinWidth: 4, legTiltAngle: 0, roundedCorners: 15,
    },
  },
  {
    id: 'soft-minimal', name: '奶油白', englishName: 'Soft Minimal', thumbnail: 'soft-minimal.webp',
    parameters: {
      material: 'plastic', plasticColor: '#F0EDE8',
      tableLength: 130, tableWidth: 65, legHeight: 72, tableThickness: 3,
      legWidth: 5, legMinWidth: 3, legTiltAngle: 0, roundedCorners: 70,
    },
  },
  {
    id: 'compact-studio', name: '紧凑工作室', englishName: 'Compact Studio', thumbnail: 'compact-studio.webp',
    parameters: {
      material: 'titanium', plasticColor: '#2C2C2C',
      tableLength: 95, tableWidth: 50, legHeight: 74, tableThickness: 2.5,
      legWidth: 4, legMinWidth: 2, legTiltAngle: 0, roundedCorners: 25,
    },
  },
];
