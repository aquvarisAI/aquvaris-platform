// Testes das regras do Firestore no emulador.
// Rodar: npm run test:rules  (precisa de Java e do emulador do Firebase)
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, addDoc, collection, updateDoc, deleteDoc, serverTimestamp, getDocs } from 'firebase/firestore';

let env: RulesTestEnvironment;
const ADMIN = { email: 'bpreschad@gmail.com', email_verified: true };

const unit = (ownerId: string, extra: Record<string, unknown> = {}) => ({
  name: 'Unidade', address: 'Rua 1', lat: -29.7, lng: -52.4, currentScore: 100, risk: 'LOW', ownerId, ...extra,
});
const contact = (extra: Record<string, unknown> = {}) => ({
  name: 'Ana', company: 'Empresa', role: '', email: 'ana@empresa.com', phone: '', segment: 'industria',
  pain: 'Resíduos', source: 'site', createdAt: serverTimestamp(), website: '', ...extra,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'aquvaris-rules-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const uid of ['alice', 'bob']) {
      await setDoc(doc(db, 'accessRequests', uid), { uid, status: 'approved' });
    }
    await setDoc(doc(db, 'accessRequests', 'carol'), { uid: 'carol', status: 'pending' });
    await setDoc(doc(db, 'units', 'unitA'), unit('alice'));
    await setDoc(doc(db, 'units', 'unitB'), unit('bob'));
  });
});

const as = (uid?: string, token?: Record<string, unknown>) =>
  (uid ? env.authenticatedContext(uid, token) : env.unauthenticatedContext()).firestore();

describe('formulário público (contactRequests)', () => {
  it('visitante sem login envia pedido válido', async () => {
    await assertSucceeds(addDoc(collection(as(), 'contactRequests'), contact()));
  });
  it('recusa quando o campo anti-robô vem preenchido', async () => {
    await assertFails(addDoc(collection(as(), 'contactRequests'), contact({ website: 'http://spam' })));
  });
  it('recusa e-mail inválido e campo extra', async () => {
    await assertFails(addDoc(collection(as(), 'contactRequests'), contact({ email: 'nao-e-email' })));
    await assertFails(addDoc(collection(as(), 'contactRequests'), contact({ extra: 'x' })));
  });
  it('recusa texto longo demais', async () => {
    await assertFails(addDoc(collection(as(), 'contactRequests'), contact({ pain: 'x'.repeat(1501) })));
  });
  it('visitante e cliente não leem pedidos; admin lê', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'contactRequests', 'r1'), { name: 'Ana' });
    });
    await assertFails(getDoc(doc(as(), 'contactRequests', 'r1')));
    await assertFails(getDocs(collection(as('alice'), 'contactRequests')));
    await assertSucceeds(getDocs(collection(as('admin', ADMIN), 'contactRequests')));
  });
  it('ninguém edita ou apaga pedido pelo app', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'contactRequests', 'r1'), { name: 'Ana' });
    });
    await assertFails(updateDoc(doc(as('admin', ADMIN), 'contactRequests', 'r1'), { name: 'B' }));
    await assertFails(deleteDoc(doc(as(), 'contactRequests', 'r1')));
  });
});

describe('vistorias (surveys)', () => {
  const survey = (unitId: string, inspectorId: string) => ({ unitId, inspectorId, timestamp: new Date().toISOString() });
  it('cliente aprovado cria vistoria na própria unidade', async () => {
    await assertSucceeds(addDoc(collection(as('alice'), 'surveys'), survey('unitA', 'alice')));
  });
  it('cliente aprovado NÃO cria vistoria na unidade de outra empresa', async () => {
    await assertFails(addDoc(collection(as('alice'), 'surveys'), survey('unitB', 'alice')));
  });
  it('não cria vistoria em unidade inexistente', async () => {
    await assertFails(addDoc(collection(as('alice'), 'surveys'), survey('naoExiste', 'alice')));
  });
  it('cliente pendente não cria vistoria', async () => {
    await assertFails(addDoc(collection(as('carol'), 'surveys'), survey('unitA', 'carol')));
  });
  it('vistoria não pode ser editada nem apagada', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'surveys', 's1'), survey('unitA', 'alice'));
    });
    await assertFails(updateDoc(doc(as('alice'), 'surveys', 's1'), { timestamp: 'x' }));
    await assertFails(deleteDoc(doc(as('alice'), 'surveys', 's1')));
  });
});

describe('unidades e importação', () => {
  it('dono importa histórico de consumo na própria unidade', async () => {
    const history = Array.from({ length: 365 }, (_, i) => ({ timestamp: `2026-01-${(i % 28) + 1}`, value: i, sourceRow: i + 2 }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'units', 'unitA'), {
      consumptionHistory: history, dataSources: [{ kind: 'agua', fileName: 'a.xlsx' }],
    }));
  });
  it('recusa histórico com mais de 3.000 medições', async () => {
    const history = Array.from({ length: 3001 }, (_, i) => ({ timestamp: '2026-01-01', value: i }));
    await assertFails(updateDoc(doc(as('alice'), 'units', 'unitA'), { consumptionHistory: history }));
  });
  it('outra empresa não lê nem altera a unidade', async () => {
    await assertFails(getDoc(doc(as('bob'), 'units', 'unitA')));
    await assertFails(updateDoc(doc(as('bob'), 'units', 'unitA'), { consumptionHistory: [] }));
  });
  it('dono não transfere a unidade para outra pessoa', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'units', 'unitA'), { ownerId: 'bob' }));
  });
  it('visitante não lê unidades', async () => {
    await assertFails(getDoc(doc(as(), 'units', 'unitA')));
  });
});

describe('CRM e acessos', () => {
  it('só a admin usa o CRM', async () => {
    await assertFails(getDocs(collection(as('alice'), 'leads')));
    await assertSucceeds(getDocs(collection(as('admin', ADMIN), 'leads')));
  });
  it('admin com e-mail não verificado não entra', async () => {
    await assertFails(getDocs(collection(as('admin', { email: 'bpreschad@gmail.com', email_verified: false }), 'leads')));
  });
  it('usuário cria só o próprio pedido de acesso, pendente', async () => {
    const req = (uid: string, status: string) => ({ uid, email: `${uid}@x.com`, status, role: 'company', plan: 'trial', tenantId: null });
    await assertSucceeds(setDoc(doc(as('dave', { email: 'dave@x.com' }), 'accessRequests', 'dave'), req('dave', 'pending')));
    await assertFails(setDoc(doc(as('erin', { email: 'erin@x.com' }), 'accessRequests', 'erin'), req('erin', 'approved')));
    await assertFails(setDoc(doc(as('erin', { email: 'erin@x.com' }), 'accessRequests', 'frank'), req('frank', 'pending')));
  });
  it('coleção não listada fica bloqueada', async () => {
    await assertFails(getDocs(collection(as('alice'), 'qualquerOutra')));
  });
});
