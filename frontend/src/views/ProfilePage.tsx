'use client';

// src/views/ProfilePage.tsx
import { useEffect, useState } from 'react';
import { ORDER_STATUS } from '../utils/orderStatus';
import { formatDay } from '../utils/http';
import { cancelOrderFlow } from '../utils/cancelOrder';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth }      from '../context/AuthContext';
import { useAuthModal } from '../context/AuthModalContext';
import { useToast }     from '../context/ToastContext';
import { cn }           from '../utils/cn';
import { formatPrice } from '@/utils/money';

interface MyBid { id:number; myAmount:number; currentPrice:number; endsAt:string; isActive:boolean; cactusId:number; cactusName:string; thumbnailUrl:string|null; status:'winning'|'outbid'|'won'|'lost'; placedAt:string; }
interface OrderItem { name:string; quantity:number; unitPrice:number; thumbnailUrl:string|null; }
interface MyOrder { id:number; orderNumber:string; status:string; orderStatus:string; paymentStatus:string; total:number; paymentMethod:string; transactionId:string|null; rejectionNote:string|null; createdAt:string; estimatedDelivery:string|null; cancellable:boolean; items:OrderItem[]; }
type Tab = 'bids' | 'orders';

const STATUS_CFG: Record<string,{label:string;cls:string}> = {
  winning:              { label:'Winning',              cls:'bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300' },
  outbid:               { label:'Outbid',               cls:'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300' },
  won:                  { label:'Won',                  cls:'bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300' },
  lost:                 { label:'Lost',                 cls:'bg-gray-100 dark:bg-gray-800 text-gray-500' },
};
const ORDER_STATUS_CFG: Record<string,{label:string;cls:string}> = {
  confirmed:            { label:'Confirmed',            cls:'bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300' },
  pending:              { label:'Pending',              cls:'bg-gray-100 dark:bg-gray-800 text-gray-500' },
  payment_failed:       { label:'Payment Failed',       cls:'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300' },
  processing:           { label:'Processing',           cls:'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300' },
  shipped:              { label:'Shipped',              cls:'bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300' },
  ...ORDER_STATUS,
};
const PAY_STATUS_CFG: Record<string,{label:string;cls:string}> = {
  paid:                 { label:'Paid',                 cls:'bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300' },
  pending_verification: { label:'Pending Verification', cls:'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300' },
  awaiting_payment:     { label:'Not Paid',             cls:'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300' },
  rejected:             { label:'Rejected',             cls:'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300' },
  cancelled:            { label:'Cancelled',            cls:'bg-gray-100 dark:bg-gray-800 text-gray-500' },
  pending:              { label:'Pending',              cls:'bg-gray-100 dark:bg-gray-800 text-gray-500' },
};

function Badge({ status, map }: { status:string; map:Record<string,{label:string;cls:string}> }) {
  const c = map[status] ?? { label: status, cls: 'bg-gray-100 text-gray-500' };
  return <span className={cn('text-[11px] font-semibold px-2.5 py-1 rounded-full', c.cls)}>{c.label}</span>;
}
function timeLeft(endsAt:string) { const ms=new Date(endsAt).getTime()-Date.now(); if(ms<=0) return 'Ended'; const h=Math.floor(ms/3600000),m=Math.floor((ms%3600000)/60000); return h>0?`${h}h ${m}m`:`${m}m`; }

export function ProfilePage() {
  const router               = useRouter();
  const searchParams         = useSearchParams();
  const { user, isLoggedIn, loading: authLoading } = useAuth();
  const { openModal }        = useAuthModal();
  const { showToast }        = useToast();

  const tabParam: Tab = searchParams?.get('tab') === 'orders' ? 'orders' : 'bids';
  const [tab,    setTab]    = useState<Tab>(tabParam);
  const [bids,   setBids]   = useState<MyBid[]>([]);
  const [orders, setOrders] = useState<MyOrder[]>([]);
  const [loading,setLoading]= useState(true);
  const [cancelling, setCancelling] = useState<number|null>(null);

  const cancel = async (order: MyOrder) => {
    setCancelling(order.id);
    try {
      if (await cancelOrderFlow(order)) {
        showToast(`Order ${order.orderNumber} cancelled`, 'info');
        setOrders(prev => prev.map(o => o.id === order.id ? { ...o, status:'cancelled', orderStatus:'cancelled', cancellable:false, paymentStatus: o.paymentStatus==='awaiting_payment' ? 'cancelled' : o.paymentStatus } : o));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel the order', 'error');
    } finally {
      setCancelling(null);
    }
  };

  useEffect(() => { setTab(tabParam); }, [tabParam]);
  const switchTab = (t: Tab) => { setTab(t); router.replace(`/profile?tab=${t}`, { scroll: false }); };

  // Wait until the session check finishes, otherwise a page refresh would
  // bounce logged-in users to /home before /api/auth/me has answered.
  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) { openModal(tab==='bids' ? 'Please log in to view your bids.' : 'Please log in to view your orders.', 'login'); router.replace('/home'); }
  }, [isLoggedIn, authLoading]);

  useEffect(() => {
    if (!isLoggedIn) return;
    setLoading(true);
    Promise.all([
      fetch('/api/auth/my-bids',   { credentials: 'include' }).then(r => r.ok ? r.json() : []),
      fetch('/api/auth/my-orders', { credentials: 'include' }).then(r => r.ok ? r.json() : []),
    ]).then(([b, o]) => { setBids(Array.isArray(b)?b:[]); setOrders(Array.isArray(o)?o:[]); })
      .catch(() => showToast('Failed to load data','error'))
      .finally(() => setLoading(false));
  }, [isLoggedIn]);

  if (!user) return null;
  const winningCount = bids.filter(b=>b.isActive&&b.status==='winning').length;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-6 mb-6 flex items-center gap-5">
        <div className="w-16 h-16 rounded-2xl bg-forest-600 text-white flex items-center justify-center font-display text-2xl flex-shrink-0">
          {user.username.slice(0,2).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="font-display text-2xl text-forest-600 dark:text-white">{user.username}</h1>
          <p className="text-sm text-gray-400 truncate">{user.email}</p>
        </div>
        <div className="hidden sm:flex gap-3">
          {[{v:bids.length,l:'Total Bids',c:false},{v:winningCount,l:'Winning',c:true},{v:orders.length,l:'Orders',c:false}].map(({v,l,c})=>(
            <div key={l} className="text-center px-4 py-2 bg-gray-50 dark:bg-gray-800 rounded-xl">
              <p className={cn('font-display text-xl',c?'text-forest-600 dark:text-forest-400':'text-gray-900 dark:text-white')}>{v}</p>
              <p className="text-[11px] text-gray-400">{l}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-xl p-1 mb-6 w-fit">
        {([{k:'bids' as Tab,i:'📋',l:`My Bids (${bids.length})`},{k:'orders' as Tab,i:'📦',l:`My Orders (${orders.length})`}]).map(({k,i,l})=>(
          <button key={k} onClick={()=>switchTab(k)} className={cn('flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium transition-all duration-200',tab===k?'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm':'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200')}>
            <span>{i}</span>{l}
          </button>
        ))}
      </div>

      {loading && <div className="space-y-3">{[1,2,3].map(i=><div key={i} className="h-20 bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse"/>)}</div>}

      {/* MY BIDS */}
      {!loading && tab==='bids' && (
        bids.length===0 ? (
          <div className="text-center py-16"><p className="text-5xl mb-4 opacity-30">🔨</p><p className="font-display text-xl text-gray-600 dark:text-gray-400 mb-2">No bids yet</p><button onClick={()=>router.push('/auctions')} className="px-5 py-2.5 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700 transition-colors">Browse Auctions</button></div>
        ) : (
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-gray-800 border-b border-gray-100 dark:border-gray-800">
                  <tr>{['Item','My Bid','Highest Bid','Status','Time Left',''].map(h=><th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-400 uppercase tracking-wider">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {bids.map(bid=>{
                    const cfg=STATUS_CFG[bid.status];
                    return (
                      <tr key={bid.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
                        <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-lg bg-forest-50 dark:bg-forest-950 flex-shrink-0 overflow-hidden flex items-center justify-center">{bid.thumbnailUrl?<img src={bid.thumbnailUrl} alt="" className="w-full h-full object-cover"/>:<span className="text-lg">🌵</span>}</div><span className="font-medium text-gray-900 dark:text-white">{bid.cactusName}</span></div></td>
                        <td className="px-4 py-3 font-medium text-gray-700 dark:text-gray-300">{formatPrice(Number(bid.myAmount))}</td>
                        <td className="px-4 py-3"><span className={cn('font-semibold',bid.myAmount>=bid.currentPrice?'text-forest-600 dark:text-forest-400':'text-red-500')}>{formatPrice(Number(bid.currentPrice))}</span></td>
                        <td className="px-4 py-3"><span className={cn('text-[11px] font-semibold px-2.5 py-1 rounded-full',cfg?.cls??'bg-gray-100 text-gray-500')}>{cfg?.label??bid.status}</span></td>
                        <td className="px-4 py-3 text-gray-400 text-xs">{bid.isActive?timeLeft(bid.endsAt):'Ended'}</td>
                        <td className="px-4 py-3">{bid.isActive&&bid.status==='outbid'&&<button onClick={()=>router.push(`/product/${bid.cactusId}`)} className="px-3 py-1.5 bg-forest-600 hover:bg-forest-700 text-white text-xs font-semibold rounded-lg transition-colors">Rebid</button>}{(bid.status==='winning'||!bid.isActive)&&<button onClick={()=>router.push(`/product/${bid.cactusId}`)} className="px-3 py-1.5 border border-gray-200 dark:border-gray-700 text-gray-500 text-xs font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">View</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* MY ORDERS */}
      {!loading && tab==='orders' && (
        orders.length===0 ? (
          <div className="text-center py-16"><p className="text-5xl mb-4 opacity-30">📦</p><p className="font-display text-xl text-gray-600 dark:text-gray-400 mb-2">No orders yet</p><button onClick={()=>router.push('/home')} className="px-5 py-2.5 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700 transition-colors">Browse Collection</button></div>
        ) : (
          <div className="flex flex-col gap-4">
            {orders.map(order=>(
              <div key={order.id} className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
                  <div className="flex items-center gap-4">
                    <div><p className="text-xs text-gray-400 mb-0.5">Order</p><p className="font-semibold text-gray-900 dark:text-white font-mono">{order.orderNumber}</p></div>
                    <div><p className="text-xs text-gray-400 mb-0.5">Date</p><p className="text-sm text-gray-600 dark:text-gray-400">{new Date(order.createdAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}</p></div>
                    {order.estimatedDelivery && order.orderStatus!=='delivered' && (
                      <div className="hidden sm:block"><p className="text-xs text-gray-400 mb-0.5">Arrives</p><p className="text-sm font-medium text-forest-700 dark:text-forest-300">{formatDay(order.estimatedDelivery,{year:undefined})}</p></div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap justify-end">
                    <Badge status={order.orderStatus??order.status} map={ORDER_STATUS_CFG} />
                    {order.paymentStatus && order.paymentStatus!=='paid' && order.orderStatus!=='cancelled' && <Badge status={order.paymentStatus} map={PAY_STATUS_CFG} />}
                    <p className="font-display text-lg text-gray-900 dark:text-white">{formatPrice(Number(order.total))}</p>
                  </div>
                </div>
                {/* Unpaid Razorpay order */}
                {order.paymentStatus==='awaiting_payment' && order.orderStatus!=='cancelled' && (
                  <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950 border-b border-amber-100 dark:border-amber-900 flex items-center gap-3 text-xs text-amber-700 dark:text-amber-300">
                    <span>⏳ This order isn&apos;t paid yet, so it won&apos;t ship.</span>
                    <button onClick={()=>router.push(`/order-confirmed?id=${order.id}`)}
                      className="ml-auto px-3 py-1.5 bg-terracotta-500 hover:bg-terracotta-600 text-white font-bold rounded-lg">Pay now</button>
                  </div>
                )}
                {/* GPay pending note */}
                {order.paymentMethod==='googlepay' && order.paymentStatus==='pending_verification' && order.orderStatus!=='cancelled' && (
                  <div className="px-5 py-2 bg-amber-50 dark:bg-amber-950 border-b border-amber-100 dark:border-amber-900 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
                    <span>⏳</span>
                    <span>Payment verification in progress — usually completed within 1–24 hours.</span>
                    {order.transactionId && <span className="ml-auto font-mono bg-amber-100 dark:bg-amber-900 px-2 py-0.5 rounded">UTR: {order.transactionId}</span>}
                  </div>
                )}
                {/* Rejection note */}
                {order.paymentStatus==='rejected' && order.rejectionNote && (
                  <div className="px-5 py-2 bg-red-50 dark:bg-red-950 border-b border-red-100 dark:border-red-900 text-xs text-red-600 dark:text-red-400">
                    ✕ Payment rejected: {order.rejectionNote}
                  </div>
                )}
                <div className="px-5 py-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={()=>router.push(`/track/${order.id}`)}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-forest-300 dark:border-forest-700 text-forest-700 dark:text-forest-300 text-xs font-semibold hover:bg-forest-50 dark:hover:bg-forest-950 transition-colors">
                      📍 Track order
                    </button>
                    {order.cancellable && (
                      <button onClick={()=>cancel(order)} disabled={cancelling===order.id}
                        className="px-3.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-60 transition-colors">
                        {cancelling===order.id ? 'Cancelling…' : '✖ Cancel order'}
                      </button>
                    )}
                    {order.cancellable && <span className="text-[11px] text-gray-400">Products are non-refundable</span>}
                  </div>
                  {order.items.map((item,i)=>(
                    <div key={i} className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-forest-50 dark:bg-forest-950 flex-shrink-0 overflow-hidden flex items-center justify-center">{item.thumbnailUrl?<img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover"/>:<span>🌵</span>}</div>
                      <div className="flex-1"><p className="text-sm font-medium text-gray-800 dark:text-gray-200">{item.name}</p><p className="text-xs text-gray-400">Qty: {item.quantity} × {formatPrice(Number(item.unitPrice))}</p></div>
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">{formatPrice((item.quantity*Number(item.unitPrice)))}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
