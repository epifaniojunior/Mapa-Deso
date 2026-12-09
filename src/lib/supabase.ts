import {
  createClient,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js';
import type { WaterPoint } from '../types/map';
import { rowToWaterPoint, type WaterPointRow } from './waterPoints';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

const POINT_COLUMNS = [
  'id',
  'official_id',
  'municipality_id',
  'name',
  'code',
  'type',
  'status',
  'longitude',
  'latitude',
  'estex',
  'nortey',
  'regional',
  'operator',
  'flow_rate_m3h',
  'design_capacity_m3h',
  'population_served',
  'water_source',
  'treatment_process',
  'address',
  'notes',
  'custom_fields',
].join(',');

export interface RemoteDataset {
  points: WaterPoint[];
  municipalityNotes: Record<string, string>;
  skipped: number;
}

export async function fetchRemoteDataset(): Promise<RemoteDataset> {
  if (!supabase) throw new Error('Supabase não configurado');

  const [pointsResult, notesResult] = await Promise.all([
    supabase.from('water_points').select(POINT_COLUMNS).order('name'),
    supabase.from('municipalities').select('id,notes'),
  ]);

  if (pointsResult.error) throw pointsResult.error;

  const rows = (pointsResult.data ?? []) as unknown as WaterPointRow[];
  const points: WaterPoint[] = [];
  let skipped = 0;

  for (const row of rows) {
    const point = rowToWaterPoint(row);
    if (point) points.push(point);
    else skipped += 1;
  }

  const municipalityNotes: Record<string, string> = {};
  if (!notesResult.error) {
    const notesRows = (notesResult.data ?? []) as Array<{
      id: string;
      notes: string | null;
    }>;
    for (const row of notesRows) {
      if (row.notes?.trim()) municipalityNotes[row.id] = row.notes;
    }
  }

  return { points, municipalityNotes, skipped };
}

export async function fetchIsEditor(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('is_editor');
  if (!error) return data === true;

  // Fallback for PostgREST schema-cache issues: RLS exposes only the current editor row.
  try {
    const { data: row, error: rowError } = await supabase
      .from('editors')
      .select('email')
      .maybeSingle();
    return !rowError && Boolean(row);
  } catch {
    return false;
  }
}

export async function getSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function signInWithGoogle(): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export function onAuthChange(
  callback: (session: Session | null) => void,
): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
  return () => data.subscription.unsubscribe();
}
