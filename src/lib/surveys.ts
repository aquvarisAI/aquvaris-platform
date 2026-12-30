import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';
import type { TechnicalSurvey } from '../types';

/** Vistorias de uma unidade, da mais recente para a mais antiga. */
async function fetchUnitSurveys(unitId: string): Promise<TechnicalSurvey[]> {
  const snap = await getDocs(query(collection(db, 'surveys'), where('unitId', '==', unitId)));
  return sortByDate(snap.docs.map((d) => ({ id: d.id, ...d.data() } as TechnicalSurvey)));
}

const sortByDate = (surveys: TechnicalSurvey[]) =>
  surveys.sort((a, b) => (b.timestamp ?? '').localeCompare(a.timestamp ?? ''));

/** Vistoria mais recente da unidade, ou null se não houver nenhuma. */
export async function fetchLatestSurvey(unitId: string): Promise<TechnicalSurvey | null> {
  return (await fetchUnitSurveys(unitId))[0] ?? null;
}

/**
 * Vistorias das unidades que a pessoa já pode ver. Uma consulta por unidade:
 * as regras do banco recusam, para clientes, uma consulta sem unidade definida.
 */
export async function fetchSurveysOfUnits(unitIds: string[]): Promise<TechnicalSurvey[]> {
  return sortByDate((await Promise.all(unitIds.map(fetchUnitSurveys))).flat());
}
