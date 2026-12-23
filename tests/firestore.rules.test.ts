// Testes das regras do Firestore no emulador.
// Rodar: npm run test:rules  (precisa de Java e do emulador do Firebase)
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, addDoc, collection, updateDoc, deleteDoc, serverTimestamp, getDocs, query, where } from 'firebase/firestore';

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
    // Dois usuários da mesma empresa (SLM) e uma unidade da empresa
    for (const uid of ['slm1', 'slm2']) {
      await setDoc(doc(db, 'accessRequests', uid), { uid, status: 'approved', tenantId: 'slm', companyName: 'SLM' });
    }
    await setDoc(doc(db, 'accessRequests', 'admin'), { uid: 'admin', status: 'approved', tenantId: null });
    await setDoc(doc(db, 'units', 'unitA'), unit('alice'));
    await setDoc(doc(db, 'units', 'unitB'), unit('bob'));
    await setDoc(doc(db, 'units', 'unitS'), unit('slm1', { tenantId: 'slm' }));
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

describe('empresas (tenant)', () => {
  it('colega da mesma empresa lê e lista as unidades da empresa', async () => {
    await assertSucceeds(getDoc(doc(as('slm2'), 'units', 'unitS')));
    await assertSucceeds(getDocs(query(collection(as('slm2'), 'units'), where('tenantId', '==', 'slm'))));
  });
  it('quem é de fora da empresa não lê nem lista', async () => {
    await assertFails(getDoc(doc(as('alice'), 'units', 'unitS')));
    await assertFails(getDocs(query(collection(as('alice'), 'units'), where('tenantId', '==', 'slm'))));
  });
  it('colega importa resíduos na unidade da empresa', async () => {
    await assertSucceeds(updateDoc(doc(as('slm2'), 'units', 'unitS'), {
      wasteHistory: [{ timestamp: '2026-11-05', material: 'Madeira', quantity: 10, unit: 'kg', sourceRow: 2 }],
    }));
  });
  it('colega não muda a empresa nem o dono da unidade', async () => {
    await assertFails(updateDoc(doc(as('slm2'), 'units', 'unitS'), { tenantId: 'outra' }));
    await assertFails(updateDoc(doc(as('slm2'), 'units', 'unitS'), { ownerId: 'slm2' }));
  });
  it('só cria unidade na própria empresa', async () => {
    await assertSucceeds(setDoc(doc(as('slm1'), 'units', 'novaS'), unit('slm1', { tenantId: 'slm' })));
    await assertFails(setDoc(doc(as('slm1'), 'units', 'novaX'), unit('slm1', { tenantId: 'outra' })));
    await assertFails(setDoc(doc(as('alice'), 'units', 'novaA'), unit('alice', { tenantId: 'slm' })));
  });
  it('recusa histórico de resíduos com mais de 3.000 registros', async () => {
    const recs = Array.from({ length: 3001 }, (_, i) => ({ timestamp: '2026-11-05', material: 'PVC', quantity: i, unit: 'kg', sourceRow: i + 2 }));
    await assertFails(updateDoc(doc(as('slm2'), 'units', 'unitS'), { wasteHistory: recs }));
  });
  it('colega cria e lê vistoria de unidade da empresa', async () => {
    await assertSucceeds(addDoc(collection(as('slm2'), 'surveys'), { unitId: 'unitS', inspectorId: 'slm2', timestamp: '2026-12-23' }));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'surveys', 'sS'), { unitId: 'unitS', inspectorId: 'slm1', timestamp: '2026-12-23' });
    });
    await assertSucceeds(getDoc(doc(as('slm2'), 'surveys', 'sS')));
    await assertFails(getDoc(doc(as('alice'), 'surveys', 'sS')));
  });
  it('admin lê e lista todas as unidades e vistorias', async () => {
    await assertSucceeds(getDoc(doc(as('admin', ADMIN), 'units', 'unitS')));
    await assertSucceeds(getDocs(collection(as('admin', ADMIN), 'units')));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'surveys', 'sS'), { unitId: 'unitS', inspectorId: 'slm1', timestamp: '2026-12-23' });
    });
    await assertSucceeds(getDoc(doc(as('admin', ADMIN), 'surveys', 'sS')));
  });
  it('admin atribui empresa a uma unidade antiga, sem mudar o dono', async () => {
    await assertSucceeds(updateDoc(doc(as('admin', ADMIN), 'units', 'unitA'), { tenantId: 'slm' }));
    await assertFails(updateDoc(doc(as('admin', ADMIN), 'units', 'unitB'), { ownerId: 'admin' }));
  });
  it('usuário comum não lista todas as unidades', async () => {
    await assertFails(getDocs(collection(as('alice'), 'units')));
  });
});
