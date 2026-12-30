export interface AfreeUiElement {
  id: string;
  label: string;
  resourceId: string;
  contentDesc: string;
  bounds: { x1: number; y1: number; x2: number; y2: number };
  center: { x: number; y: number };
}

export const AFREE_SCREEN_WIDTH = 1080;
export const AFREE_SCREEN_HEIGHT = 2400;
export const AFREE_DEFAULT_SCREEN_URL = '/afree-screen.png';

/**
 * Real clickable UI nodes extracted from Run #15 (com.arround.afree/.MainActivity)
 * ui_hierarchy.xml on Android 14 (1080x2400).
 */
export const AFREE_ELEMENTS: AfreeUiElement[] = [
  {
    id: 'afree-1',
    label: 'Like',
    resourceId: 'short-like',
    contentDesc: '',
    bounds: { x1: 933, y1: 1191, x2: 1049, y2: 1360 },
    center: { x: 991, y: 1275 },
  },
  {
    id: 'afree-2',
    label: 'Commentaires',
    resourceId: '',
    contentDesc: '',
    bounds: { x1: 933, y1: 1407, x2: 1049, y2: 1576 },
    center: { x: 991, y: 1491 },
  },
  {
    id: 'afree-3',
    label: 'Partager',
    resourceId: '',
    contentDesc: '',
    bounds: { x1: 933, y1: 1624, x2: 1049, y2: 1740 },
    center: { x: 991, y: 1682 },
  },
  {
    id: 'afree-4',
    label: 'Auteur (@Ophelia)',
    resourceId: '',
    contentDesc: '@Ophelia',
    bounds: { x1: 42, y1: 1832, x2: 881, y2: 1937 },
    center: { x: 461, y: 1884 },
  },
  {
    id: 'afree-5',
    label: 'Muet / Son',
    resourceId: '',
    contentDesc: '',
    bounds: { x1: 949, y1: 1807, x2: 1033, y2: 1891 },
    center: { x: 991, y: 1849 },
  },
  {
    id: 'afree-6',
    label: 'Signaler (drapeau)',
    resourceId: '',
    contentDesc: '',
    bounds: { x1: 949, y1: 1960, x2: 1033, y2: 2044 },
    center: { x: 991, y: 2002 },
  },
  {
    id: 'afree-7',
    label: 'Actualiser (Retry)',
    resourceId: '',
    contentDesc: 'Retry',
    bounds: { x1: 933, y1: 146, x2: 1038, y2: 251 },
    center: { x: 985, y: 198 },
  },
  {
    id: 'afree-8',
    label: 'Shorts',
    resourceId: '',
    contentDesc: 'Shorts',
    bounds: { x1: 0, y1: 2106, x2: 360, y2: 2185 },
    center: { x: 180, y: 2145 },
  },
  {
    id: 'afree-9',
    label: 'Videos',
    resourceId: '',
    contentDesc: 'Videos',
    bounds: { x1: 360, y1: 2106, x2: 720, y2: 2185 },
    center: { x: 540, y: 2145 },
  },
  {
    id: 'afree-10',
    label: 'Channels',
    resourceId: '',
    contentDesc: 'Channels',
    bounds: { x1: 720, y1: 2106, x2: 1080, y2: 2185 },
    center: { x: 900, y: 2145 },
  },
  {
    id: 'afree-11',
    label: 'Feed',
    resourceId: '',
    contentDesc: 'Feed',
    bounds: { x1: 0, y1: 2197, x2: 216, y2: 2338 },
    center: { x: 108, y: 2267 },
  },
  {
    id: 'afree-12',
    label: 'Apps',
    resourceId: '',
    contentDesc: 'Apps',
    bounds: { x1: 216, y1: 2197, x2: 432, y2: 2338 },
    center: { x: 324, y: 2267 },
  },
  {
    id: 'afree-13',
    label: 'Create (+)',
    resourceId: '',
    contentDesc: 'Create',
    bounds: { x1: 432, y1: 2197, x2: 648, y2: 2338 },
    center: { x: 540, y: 2267 },
  },
  {
    id: 'afree-14',
    label: 'Chats',
    resourceId: '',
    contentDesc: 'Chats',
    bounds: { x1: 648, y1: 2197, x2: 864, y2: 2338 },
    center: { x: 756, y: 2267 },
  },
  {
    id: 'afree-15',
    label: 'Profile',
    resourceId: '',
    contentDesc: 'Profile',
    bounds: { x1: 864, y1: 2197, x2: 1080, y2: 2338 },
    center: { x: 972, y: 2267 },
  },
];

export function findAfreeElementAt(x: number, y: number): AfreeUiElement | null {
  for (const el of AFREE_ELEMENTS) {
    if (x >= el.bounds.x1 && x <= el.bounds.x2 && y >= el.bounds.y1 && y <= el.bounds.y2) {
      return el;
    }
  }
  return null;
}
