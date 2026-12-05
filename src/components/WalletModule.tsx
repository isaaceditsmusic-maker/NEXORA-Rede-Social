import React, { useEffect, useState } from 'react';
import {
  doc,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  updateDoc,
  addDoc,
  getCountFromServer,
  serverTimestamp,
} from 'firebase/firestore';
import { Wallet, ShieldCheck, ArrowUpRight, TrendingUp, AlertCircle } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { WalletAccount, WalletTransaction, formatCurrency } from '../types/nexora';

interface WalletModuleProps {
  mode: 'wallet' | 'creator';
}

export function WalletModule({ mode }: WalletModuleProps) {
  const { firebaseUser, idToken } = useAuth();
  const [wallet, setWallet] = useState<WalletAccount | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [payoutMethodLabel, setPayoutMethodLabel] = useState('');
  const [currency, setCurrency] = useState<'EUR' | 'USD' | 'GBP' | 'BRL'>('EUR');
  const [paymentStatus, setPaymentStatus] = useState<{ configured: boolean; message: string; requiredEnvVars?: string[] } | null>(null);

  // Real Creator stats
  const [followersCount, setFollowersCount] = useState(0);
  const [videosCount, setVideosCount] = useState(0);
  const [totalViews, setTotalViews] = useState(0);
  const [minFollowersRequired, setMinFollowersRequired] = useState(100);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    const unsubWallet = onSnapshot(
      doc(db, 'wallets', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as WalletAccount;
          setWallet(data);
          setPayoutMethodLabel(data.payoutMethodLabel || '');
          if (data.currency) setCurrency(data.currency);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `wallets/${firebaseUser.uid}`)
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'wallets', firebaseUser.uid, 'transactions'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setTransactions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTransaction, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `wallets/${firebaseUser.uid}/transactions`)
    );

    if (idToken) {
      apiFetch<{ configured: boolean; message: string; requiredEnvVars?: string[] }>('/api/payments/status', {}, idToken)
        .then(setPaymentStatus)
        .catch(() => {});
    }

    getCountFromServer(query(collection(db, 'follows'), where('targetUserId', '==', firebaseUser.uid)))
      .then((s) => setFollowersCount(s.data().count))
      .catch(() => {});

    const unsubVideos = onSnapshot(
      query(collection(db, 'videos'), where('creatorId', '==', firebaseUser.uid), limit(50)),
      (snap) => {
        setVideosCount(snap.size);
        const views = snap.docs.reduce((sum, d) => sum + Number(d.data().viewsCount || 0), 0);
        setTotalViews(views);
      },
      () => {}
    );

    const unsubConfig = onSnapshot(
      query(collection(db, 'platformConfig'), limit(1)),
      (snap) => {
        if (!snap.empty) {
          setMinFollowersRequired(Number(snap.docs[0].data().creatorEligibilityMinFollowers ?? 100));
        }
      },
      () => {}
    );

    return () => {
      unsubWallet();
      unsubTx();
      unsubVideos();
      unsubConfig();
    };
  }, [firebaseUser, idToken]);

  const handleSavePayoutMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'wallets', firebaseUser.uid), {
        currency,
        payoutMethodLabel: payoutMethodLabel.trim().slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      setFeedback('Método de recebimento e moeda preferencial guardados.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `wallets/${firebaseUser.uid}`);
    }
  };

  const handleRequestPayout = async () => {
    if (!firebaseUser || !wallet) return;
    if (!paymentStatus?.configured || wallet.availableCents <= 0) {
      setFeedback(
        wallet.availableCents <= 0
          ? 'Saldo disponível é 0,00. Não existem fundos reais liquidados para levantamento.'
          : 'Configure STRIPE_SECRET_KEY para processar levantamentos autorizados.'
      );
      return;
    }
    await addDoc(collection(db, 'wallets', firebaseUser.uid, 'transactions'), {
      ownerId: firebaseUser.uid,
      type: 'payout_request',
      amountCents: wallet.availableCents,
      currency: wallet.currency,
      status: 'pending',
      description: 'Pedido de levantamento verificado',
      createdAt: serverTimestamp(),
    });
    setFeedback('Pedido de levantamento submetido para liquidação.');
  };

  const eligibleForMonetization = followersCount >= minFollowersRequired;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {paymentStatus && !paymentStatus.configured && (
        <div className="border border-amber-300/80 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              Integrações Financeiras Reais — Provedor Comercial Pendente
            </p>
            <p className="text-amber-800 dark:text-amber-300">
              A NEXORA nunca simula saldos nem receitas fictícias. Para processar pagamentos, assinaturas, gorjetas e levantamentos reais, configure{' '}
              <span className="font-mono">STRIPE_SECRET_KEY</span> e <span className="font-mono">STRIPE_WEBHOOK_SECRET</span> em Settings &gt; Secrets.
            </p>
          </div>
        </div>
      )}

      {mode === 'wallet' ? (
        <>
          <section className="grid md:grid-cols-3 gap-4">
            <div className="nexora-surface rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Saldo Disponível Real</span>
                <Wallet className="w-4 h-4 text-[#0066FF]" />
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
                {formatCurrency(wallet?.availableCents || 0, wallet?.currency || 'EUR')}
              </p>
            </div>
            <div className="nexora-surface rounded-2xl p-5">
              <div className="text-xs text-slate-500">Em Liquidação</div>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
                {formatCurrency(wallet?.pendingCents || 0, wallet?.currency || 'EUR')}
              </p>
            </div>
            <div className="nexora-surface rounded-2xl p-5 flex flex-col justify-between">
              <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                <span>Proteção Antifraude Ativa</span>
              </div>
              <button
                type="button"
                onClick={handleRequestPayout}
                className="nexora-btn-primary mt-3 w-full py-2.5 px-3 text-xs flex items-center justify-center gap-1.5"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Solicitar Levantamento</span>
              </button>
            </div>
          </section>

          <form onSubmit={handleSavePayoutMethod} className="nexora-surface rounded-2xl p-5 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Conta Bancária / IBAN ou Conta Stripe Connect
              </label>
              <input
                type="text"
                value={payoutMethodLabel}
                onChange={(e) => setPayoutMethodLabel(e.target.value)}
                placeholder="Ex: IBAN PT50... (titular verificado)"
                className="nexora-input px-3.5 py-2 text-sm"
              />
            </div>
            <div className="w-28">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Moeda</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'EUR' | 'USD' | 'GBP' | 'BRL')}
                className="nexora-input px-3 py-2 text-sm"
              >
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
                <option value="BRL">BRL</option>
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer hover:opacity-90"
            >
              Guardar Método
            </button>
          </form>

          {feedback && <p className="text-xs text-[#0066FF] font-medium">{feedback}</p>}

          <section className="nexora-surface rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Histórico de Movimentos</h3>
            {transactions.length === 0 ? (
              <p className="text-xs text-slate-500">Sem transações registadas.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {transactions.map((tx) => (
                  <div key={tx.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{tx.description}</p>
                      <p className="text-slate-500">Tipo: {tx.type} · Estado: {tx.status}</p>
                    </div>
                    <span className="font-mono tabular-nums font-bold">
                      {formatCurrency(tx.amountCents, tx.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        /* Creator Monetization Dashboard */
        <section className="space-y-6">
          <div className="grid sm:grid-cols-4 gap-4">
            <div className="nexora-surface rounded-2xl p-5">
              <p className="text-xs text-slate-500">Seguidores Reais</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">{followersCount}</p>
            </div>
            <div className="nexora-surface rounded-2xl p-5">
              <p className="text-xs text-slate-500">Vídeos Publicados</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">{videosCount}</p>
            </div>
            <div className="nexora-surface rounded-2xl p-5">
              <p className="text-xs text-slate-500">Visualizações Totais</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">{totalViews}</p>
            </div>
            <div className="nexora-surface rounded-2xl p-5">
              <p className="text-xs text-slate-500">Receita Liquidada</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                {formatCurrency(wallet?.availableCents || 0, wallet?.currency || 'EUR')}
              </p>
            </div>
          </div>

          <div className="nexora-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#0066FF]" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Critérios de Elegibilidade & Programas de Monetização
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Estado atual:{' '}
              <span className="font-semibold">
                {eligibleForMonetization
                  ? 'Elegível para monetização (aguarda provedor Stripe Connect)'
                  : `Em progresso (${followersCount} / ${minFollowersRequired} seguidores necessários)`}
              </span>
            </p>
            <div className="grid sm:grid-cols-3 gap-4 pt-2 text-xs">
              <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80">
                <p className="font-semibold text-slate-900 dark:text-white">Publicidade & Vídeos</p>
                <p className="text-slate-500 mt-1">Partilha de receitas verificada por visualizações reais em NEXORA Video.</p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80">
                <p className="font-semibold text-slate-900 dark:text-white">Assinaturas & Gorjetas</p>
                <p className="text-slate-500 mt-1">Apoio recorrente e presentes ao vivo liquidados via Stripe.</p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80">
                <p className="font-semibold text-slate-900 dark:text-white">Parcerias Comerciais</p>
                <p className="text-slate-500 mt-1">Integração direta de produtos do NEXORA Market nos seus vídeos.</p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
