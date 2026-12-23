import type { Club } from '../types';

type Spec = Omit<Club, 'id' | 'order' | 'createdAt'>;
/** A common 13-club set (the 14th club is the putter) with no shot data attached. */
export const STARTER_BAG: Spec[] = [
  { name: 'Driver', shortName: 'D', category: 'driver', loft: 10.5 },
  { name: '3 Wood', shortName: '3W', category: 'wood', loft: 15 },
  { name: '5 Wood', shortName: '5W', category: 'wood', loft: 18 },
  { name: '4 Hybrid', shortName: '4H', category: 'hybrid', loft: 22 },
  { name: '5 Iron', shortName: '5i', category: 'iron', loft: 25 },
  { name: '6 Iron', shortName: '6i', category: 'iron', loft: 28 },
  { name: '7 Iron', shortName: '7i', category: 'iron', loft: 32 },
  { name: '8 Iron', shortName: '8i', category: 'iron', loft: 36 },
  { name: '9 Iron', shortName: '9i', category: 'iron', loft: 41 },
  { name: 'Pitching Wedge', shortName: 'PW', category: 'wedge', loft: 46 },
  { name: 'Gap Wedge', shortName: '50°', category: 'wedge', loft: 50 },
  { name: 'Sand Wedge', shortName: '54°', category: 'wedge', loft: 54 },
  { name: 'Lob Wedge', shortName: '58°', category: 'wedge', loft: 58 },
];
