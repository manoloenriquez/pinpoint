import Dexie, { type EntityTable } from 'dexie';
import type { Club, Hole, Session, Settings, Shot } from '@/lib/types';

export interface KvRow {
  key: string;
  value: unknown;
}

export class PinpointDB extends Dexie {
  clubs!: EntityTable<Club, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  shots!: EntityTable<Shot, 'id'>;
  holes!: EntityTable<Hole, 'id'>;
  kv!: EntityTable<KvRow, 'key'>;
  constructor(name = 'pinpoint') {
    super(name);
    this.version(1).stores({
      clubs: 'id, order',
      sessions: 'id, startedAt',
      shots: 'id, sessionId, clubId, createdAt',
      holes: 'id, createdAt',
      kv: 'key',
    });
  }
}

export const db = new PinpointDB();

export const DEFAULT_SETTINGS: Settings = {
  golferName: '',
  hand: 'right',
  units: 'yards',
  risk: 0.5,
  simCount: 10_000,
  model: 'smoothed',
  excludeOutliers: false,
  onboarded: false,
};
