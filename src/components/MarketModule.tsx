import React, { useEffect, useState, useRef } from 'react';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { ShoppingBag, ShoppingCart, Plus, Star, CreditCard, PackageCheck, Minus, Trash2, PauseCircle, PlayCircle, Store } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { ProductRecord, OrderRecord, formatCurrency, LIMITS } from '../types/nexora';

interface MarketModuleProps {
  searchQuery: string;
}

export function MarketModule({ searchQuery }: MarketModuleProps) {
  const { firebaseUser, profile, idToken, sendNotification } = useAuth();
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [myProducts, setMyProducts] = useState<ProductRecord[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<OrderRecord[]>([]);
  const [sellerOrders, setSellerOrders] = useState<OrderRecord[]>([]);
  const [cart, setCart] = useState<{ product: ProductRecord; qty: number }[]>([]);
  const [paymentStatus, setPaymentStatus] = useState<{ configured: boolean; message: string } | null>(null);
  const [tab, setTab] = useState<'catalog' | 'cart' | 'orders' | 'sell'>('catalog');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // New product form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Tecnologia');
  const [priceEur, setPriceEur] = useState('49.90');
  const [currency, setCurrency] = useState<'EUR' | 'USD' | 'GBP' | 'BRL'>('EUR');
  const [stock, setStock] = useState('10');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [presetImage, setPresetImage] = useState<string>('/src/assets/images/market_headphones_product_1796464866373.jpg');
  const [shippingCity, setShippingCity] = useState('Lisboa');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Reviews
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null);
  const [reviews, setReviews] = useState<{ id: string; authorName: string; rating: number; comment: string }[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const imgInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('status', '==', 'active'), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ProductRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setProducts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubMyProducts = onSnapshot(
      query(collection(db, 'products'), where('sellerId', '==', firebaseUser.uid), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ProductRecord, 'id'>) }))
          .filter((p) => p.status !== 'removed')
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setMyProducts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubBuyerOrders = onSnapshot(
      query(collection(db, 'orders'), where('buyerId', '==', firebaseUser.uid), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setBuyerOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubSellerOrders = onSnapshot(
      query(collection(db, 'orders'), where('sellerId', '==', firebaseUser.uid), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setSellerOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    if (idToken) {
      apiFetch<{ configured: boolean; message: string }>('/api/payments/status', {}, idToken)
        .then(setPaymentStatus)
        .catch(() => {});
    }

    return () => {
      unsubProducts();
      unsubMyProducts();
      unsubBuyerOrders();
      unsubSellerOrders();
    };
  }, [firebaseUser, idToken]);

  const handlePublishProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    const priceCents = Math.round(Number(priceEur) * 100);
    const stockNum = Math.max(0, Math.round(Number(stock)));
    if (!priceCents || priceCents <= 0) {
      setFeedback('Indique um preço válido.');
      return;
    }

    try {
      let imageUrl = presetImage;
      if (imageFile) {
        const uploaded = await uploadMediaFile(imageFile, imageFile.name, idToken);
        imageUrl = uploaded.url;
      }

      await addDoc(collection(db, 'products'), {
        sellerId: firebaseUser.uid,
        sellerName: profile.displayName.slice(0, 80),
        title: title.trim().slice(0, LIMITS.TITLE_MAX),
        description: description.trim().slice(0, LIMITS.DESCRIPTION_MAX),
        category: category.slice(0, 40) || 'Geral',
        priceCents,
        currency,
        stock: stockNum,
        imageUrl,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setTitle('');
      setDescription('');
      setImageFile(null);
      setFeedback('Produto publicado no NEXORA Market.');
      setTab('catalog');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao publicar produto.');
    }
  };

  const toggleProductStatus = async (p: ProductRecord) => {
    const nextStatus = p.status === 'active' ? 'paused' : 'active';
    try {
      await updateDoc(doc(db, 'products', p.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${p.id}`);
    }
  };

  const deleteOwnProduct = async (p: ProductRecord) => {
    try {
      await deleteDoc(doc(db, 'products', p.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${p.id}`);
    }
  };

  const addToCart = (product: ProductRecord) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) => (i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { product, qty: 1 }];
    });
    setFeedback(`"${product.title}" adicionado ao carrinho.`);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => (item.product.id === productId ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const handleCheckout = async () => {
    if (!firebaseUser || !profile || cart.length === 0) return;
    setFeedback(null);
    try {
      for (const item of cart) {
        const totalCents = item.product.priceCents * item.qty;
        const orderRef = await addDoc(collection(db, 'orders'), {
          buyerId: firebaseUser.uid,
          sellerId: item.product.sellerId,
          productId: item.product.id,
          productTitle: item.product.title.slice(0, 140),
          quantity: item.qty,
          totalCents,
          currency: item.product.currency,
          status: paymentStatus?.configured ? 'pending_payment' : 'awaiting_provider',
          shippingCity: shippingCity.trim() || 'Lisboa',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await addDoc(collection(db, 'wallets', firebaseUser.uid, 'transactions'), {
          ownerId: firebaseUser.uid,
          type: 'order_checkout',
          amountCents: totalCents,
          currency: item.product.currency,
          status: paymentStatus?.configured ? 'pending' : 'requires_provider',
          description: `Encomenda: ${item.product.title}`,
          createdAt: serverTimestamp(),
        });

        await sendNotification(
          item.product.sellerId,
          'order',
          `${profile.displayName} criou uma encomenda (${item.qty}x ${item.product.title}).`
        );

        if (paymentStatus?.configured) {
          const checkout = await apiFetch<{ checkoutUrl: string }>(
            '/api/payments/checkout-session',
            {
              method: 'POST',
              body: JSON.stringify({
                productTitle: item.product.title,
                amountCents: totalCents,
                currency: item.product.currency,
                orderId: orderRef.id,
              }),
            },
            idToken
          );
          if (checkout.checkoutUrl) {
            window.location.assign(checkout.checkoutUrl);
            return;
          }
        }
      }

      setCart([]);
      setTab('orders');
      setFeedback(
        paymentStatus?.configured
          ? 'Encomenda registada e redirecionada para pagamento.'
          : 'Encomenda registada com estado "Aguarda Provedor de Pagamento" (configure STRIPE_SECRET_KEY para pagamento real com cartão).'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao processar encomenda.');
    }
  };

  const cancelBuyerOrder = async (o: OrderRecord) => {
    try {
      await updateDoc(doc(db, 'orders', o.id), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${o.id}`);
    }
  };

  const advanceSellerOrderStatus = async (o: OrderRecord, status: 'paid' | 'shipped' | 'delivered') => {
    try {
      await updateDoc(doc(db, 'orders', o.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await sendNotification(o.buyerId, 'order', `A sua encomenda "${o.productTitle}" passou para: ${status}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${o.id}`);
    }
  };

  const openReviews = async (p: ProductRecord) => {
    setSelectedProduct(p);
    const snap = await getDocs(collection(db, 'products', p.id, 'reviews'));
    setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as { authorName: string; rating: number; comment: string }) })));
  };

  const submitReview = async () => {
    if (!firebaseUser || !profile || !selectedProduct || reviewComment.trim().length < 2) return;
    try {
      await addDoc(collection(db, 'products', selectedProduct.id, 'reviews'), {
        authorId: firebaseUser.uid,
        authorName: profile.displayName.slice(0, 80),
        rating: reviewRating,
        comment: reviewComment.trim().slice(0, 600),
        createdAt: serverTimestamp(),
      });
      setReviewComment('');
      await openReviews(selectedProduct);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `products/${selectedProduct.id}/reviews`);
    }
  };

  const categories = Array.from(new Set(products.map((p) => p.category)));
  const filteredProducts = products.filter((p) => {
    const matchCategory = categoryFilter === 'all' || p.category === categoryFilter;
    if (!matchCategory) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
  });

  const cartTotalsByCurrency = cart.reduce<Record<string, number>>((acc, item) => {
    acc[item.product.currency] = (acc[item.product.currency] || 0) + item.product.priceCents * item.qty;
    return acc;
  }, {});

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-xl">
          {([
            ['catalog', 'Catálogo'],
            ['cart', `Carrinho (${cart.reduce((s, i) => s + i.qty, 0)})`],
            ['orders', `Encomendas (${buyerOrders.length + sellerOrders.length})`],
            ['sell', `Vender (${myProducts.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                tab === key
                  ? 'bg-white dark:bg-[#0D111A] text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {paymentStatus && (
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-[#0066FF]" />
            <span>{paymentStatus.configured ? 'Stripe Ativo' : 'Gateway Stripe pendente de STRIPE_SECRET_KEY'}</span>
          </div>
        )}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/70 text-xs text-blue-700 dark:text-blue-200">
          {feedback}
        </div>
      )}

      {tab === 'catalog' && (
        <>
          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-[#0066FF] text-white'
                    : 'nexora-surface text-slate-600 dark:text-slate-300'
                }`}
              >
                Todas as Categorias
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#0066FF] text-white'
                      : 'nexora-surface text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <div className="nexora-surface rounded-2xl p-10 text-center">
              <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Catálogo vazio</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Publique o primeiro produto real no NEXORA Market para iniciar vendas internacionais.
              </p>
              <button
                type="button"
                onClick={() => setTab('sell')}
                className="nexora-btn-primary px-4 py-2 text-xs"
              >
                Publicar Produto
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProducts.map((p) => (
                <div
                  key={p.id}
                  className="nexora-surface rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#0066FF]/60 transition-colors"
                >
                  <div>
                    <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-900 overflow-hidden">
                      <img
                        src={p.imageUrl || '/src/assets/images/market_headphones_product_1796464866373.jpg'}
                        alt={p.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 space-y-2">
                      <div className="text-xs text-slate-500">
                        {p.category} · Vendedor: {p.sellerName} · Stock: {p.stock}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{p.title}</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{p.description}</p>
                    </div>
                  </div>
                  <div className="p-4 pt-0 flex items-center justify-between gap-2">
                    <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCurrency(p.priceCents, p.currency)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openReviews(p)}
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#0066FF] cursor-pointer"
                        title="Avaliações"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => addToCart(p)}
                        className="nexora-btn-primary px-3 py-2 text-xs flex items-center gap-1.5"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Adicionar</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {selectedProduct && (
            <div className="nexora-surface rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Avaliações: {selectedProduct.title}
                </h4>
                <button type="button" onClick={() => setSelectedProduct(null)} className="text-xs text-slate-500 cursor-pointer">
                  Fechar
                </button>
              </div>
              <div className="space-y-2">
                {reviews.length === 0 ? (
                  <p className="text-xs text-slate-500">Sem avaliações ainda.</p>
                ) : (
                  reviews.map((r) => (
                    <div key={r.id} className="text-xs p-3 rounded-xl bg-slate-50 dark:bg-[#06080D]">
                      <span className="font-semibold">{r.authorName}</span> · {r.rating}/5 — {r.comment}
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <select
                  value={reviewRating}
                  onChange={(e) => setReviewRating(Number(e.target.value))}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#06080D] text-xs"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n} estrelas</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Escreva a sua avaliação..."
                  className="nexora-input flex-1 px-3 py-2 text-xs"
                />
                <button type="button" onClick={submitReview} className="nexora-btn-primary px-4 py-2 text-xs">
                  Avaliar
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'cart' && (
        <section className="nexora-surface rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Carrinho de Compras</h3>
          {cart.length === 0 ? (
            <p className="text-xs text-slate-500">O carrinho está vazio.</p>
          ) : (
            <>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {cart.map((item) => (
                  <div key={item.product.id} className="py-3.5 flex items-center justify-between gap-4 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">{item.product.title}</p>
                      <p className="text-xs text-slate-500">
                        {formatCurrency(item.product.priceCents, item.product.currency)} cada
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.product.id, -1)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-mono tabular-nums w-6 text-center">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.product.id, 1)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="font-mono tabular-nums font-semibold shrink-0">
                      {formatCurrency(item.product.priceCents * item.qty, item.product.currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex-1 min-w-[220px]">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Cidade / Morada de Entrega
                  </label>
                  <input
                    type="text"
                    value={shippingCity}
                    onChange={(e) => setShippingCity(e.target.value)}
                    className="nexora-input max-w-sm px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Total</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {Object.entries(cartTotalsByCurrency)
                      .map(([curr, cents]) => formatCurrency(cents, curr))
                      .join(' + ')}
                  </p>
                </div>
              </div>

              <button type="button" onClick={handleCheckout} className="nexora-btn-primary px-5 py-2.5 text-xs">
                {paymentStatus?.configured ? 'Pagar com Stripe Checkout' : 'Registar Encomenda (Provedor Pendente)'}
              </button>
            </>
          )}
        </section>
      )}

      {tab === 'orders' && (
        <div className="space-y-6">
          <section className="nexora-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#0066FF]" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">As Minhas Compras</h3>
            </div>
            {buyerOrders.length === 0 ? (
              <p className="text-xs text-slate-500">Ainda não efetuou encomendas.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {buyerOrders.map((o) => (
                  <div key={o.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-sm text-slate-900 dark:text-white">{o.productTitle}</p>
                      <p className="text-slate-500">
                        Qtd: {o.quantity} · Destino: {o.shippingCity} · Estado: {o.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums font-bold text-sm">
                        {formatCurrency(o.totalCents, o.currency)}
                      </span>
                      {(o.status === 'pending_payment' || o.status === 'awaiting_provider') && (
                        <button
                          type="button"
                          onClick={() => cancelBuyerOrder(o)}
                          className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="nexora-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-[#0066FF]" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Encomendas Recebidas (Vendedor)</h3>
            </div>
            {sellerOrders.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhuma venda registada ainda.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sellerOrders.map((o) => (
                  <div key={o.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-sm text-slate-900 dark:text-white">{o.productTitle}</p>
                      <p className="text-slate-500">
                        Qtd: {o.quantity} · Destino: {o.shippingCity} · Estado: {o.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums font-bold text-sm mr-2">
                        {formatCurrency(o.totalCents, o.currency)}
                      </span>
                      {o.status !== 'cancelled' && o.status !== 'delivered' && (
                        <>
                          <button
                            type="button"
                            onClick={() => advanceSellerOrderStatus(o, 'shipped')}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-[#0066FF] cursor-pointer"
                          >
                            Marcar Enviada
                          </button>
                          <button
                            type="button"
                            onClick={() => advanceSellerOrderStatus(o, 'delivered')}
                            className="nexora-btn-primary px-2.5 py-1.5"
                          >
                            Entregue
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'sell' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handlePublishProduct} className="lg:col-span-7 nexora-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0066FF]" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Publicar Produto no NEXORA Market</h3>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Nome do Produto</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Auscultadores Studio Reference"
                  className="nexora-input px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Categoria</label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="nexora-input px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Preço</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.50"
                  value={priceEur}
                  onChange={(e) => setPriceEur(e.target.value)}
                  className="nexora-input px-3.5 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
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
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Stock</label>
                  <input
                    type="number"
                    min="1"
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="nexora-input px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Descrição detalhada, especificações e condições de envio..."
              className="nexora-input px-3.5 py-2.5 text-sm"
            />

            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={imgInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer hover:border-[#0066FF]"
              >
                {imageFile ? `Imagem: ${imageFile.name}` : 'Carregar Foto do Produto'}
              </button>
              <select
                value={presetImage}
                onChange={(e) => setPresetImage(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#06080D] text-xs"
              >
                <option value="/src/assets/images/market_headphones_product_1796464866373.jpg">Foto Studio: Auscultadores</option>
                <option value="/src/assets/images/market_smartwatch_product_1796464866148.jpg">Foto Studio: Smartwatch</option>
              </select>
            </div>

            <button type="submit" className="nexora-btn-primary px-5 py-2.5 text-xs">
              Publicar no Catálogo
            </button>
          </form>

          <section className="lg:col-span-5 nexora-surface rounded-2xl p-6 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Os Meus Produtos ({myProducts.length})</h3>
            {myProducts.length === 0 ? (
              <p className="text-xs text-slate-500">Ainda não publicou nenhum produto.</p>
            ) : (
              <div className="space-y-2.5">
                {myProducts.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#06080D] border border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">{p.title}</p>
                      <p className="text-slate-500 font-mono tabular-nums">
                        {formatCurrency(p.priceCents, p.currency)} · {p.status === 'active' ? 'Ativo' : 'Pausado'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleProductStatus(p)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        title={p.status === 'active' ? 'Pausar' : 'Ativar'}
                      >
                        {p.status === 'active' ? <PauseCircle className="w-4 h-4" /> : <PlayCircle className="w-4 h-4 text-[#0066FF]" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteOwnProduct(p)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-red-500 cursor-pointer"
                        title="Remover produto"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
