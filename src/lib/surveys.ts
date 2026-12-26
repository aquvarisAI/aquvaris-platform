import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';
import type { TechnicalSurvey } from '../types';

/** Vistoria mais recente da unidade, ou null se não houver nenhuma. */
export async function fetchLatestSurvey(unitId: string): Promise<TechnicalSurvey | null> {
  const snap = await getDocs(query(collection(db, 'surveys'), where('unitId', '==', unitId)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as TechnicalSurvey))
    .sort((a, b) => (b.timestamp ?? '').localeCompare(a.timestamp ?? ''))[0] ?? null;
}
