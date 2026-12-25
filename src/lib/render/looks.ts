import type { Look } from '../types.ts';

const PAPER: Look = { id: 'paper', name: 'کاغەز', back: '#FAF7EF', arabic: '#10151A', tafsir: '#143D33' };

/** In the order in which the app offers them. */
export const LOOKS: Look[] = [
  PAPER,
  { id: 'night', name: 'شەو', back: '#101A2C', arabic: '#F5F7FB', tafsir: '#B7C6DE' },
  {
    id: 'dawn',
    name: 'چێشتەنگاو',
    back: [
      [0, '#A9C1D6'],
      [0.55, '#DCDFDC'],
      [1, '#F3E0C4']
    ],
    arabic: '#142132',
    tafsir: '#2C3D50',
    reciter: 0.84
  },
  { id: 'green', name: 'سەوز', back: '#123F37', arabic: '#FBF8EC', tafsir: '#BFDACF' },
  { id: 'black', name: 'ڕەش', back: '#050505', arabic: '#FFFFFF', tafsir: '#C9C9C9' }
];

/** An unknown id, for example from a project of a newer version, gives the first look instead of a broken picture. */
export const lookOf = (id: string): Look => LOOKS.find((look) => look.id === id) ?? PAPER;
