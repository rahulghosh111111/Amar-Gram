'use client';

// src/views/AdminPage.tsx
// Complete admin page with:
//  1. DB-connected stat widgets + revenue chart
//  2. Full inventory table with add/edit/delete
//  3. Add Product modal (name, photos, category, description, price, auction toggle)
//  4. Payment Verification section (Google Pay orders awaiting approval)
//  5. Orders (counts, stage, delivery date, delivery person) — live
//  6. Delivery staff, and In Stock / Out of Stock with "Notify" for products

import { categoryEmoji } from '../utils/categoryEmoji';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminService, AdminStats } from '../services/adminService';
import { categoryService }          from '../services/categoryService';
import { CactusListItem, Category } from '../types';
import { Badge }    from '../components/ui/Badge';
import { useToast } from '../context/ToastContext';
import { useAuth }  from '../context/AuthContext';
import { cn }       from '../utils/cn';
import { formatPrice } from '@/utils/money';
import { jsonFetch } from '../utils/http';
import { cactusService } from '../services/cactusService';
import { expiryState, formatDate, LOW_STOCK, EXPIRY_SOON_DAYS } from '../utils/grocery';
import { OrdersPanel, DeliveryStaffPanel, type DeliveryPerson } from '../components/admin/FulfilmentPanels';
import { SellersPanel } from '../components/admin/SellersPanel';

// ── Types ─────────────────────────────────────────────────────
type ModalMode = 'add' | 'edit' | null;

interface CactusForm {
  name: string; description: string; categoryId: string;
  basePrice: string; forAuction: boolean; startPrice: string;
  bidIncrement: string; auctionHours: string; videoUrl: string;
  // grocery fields (inventory sheet)
  nameBn: string; packSize: string; stockQty: string; mfdDate: string; expiryDate: string; sku: string;
}
const EMPTY_FORM: CactusForm = {
  name:'', description:'', categoryId:'', basePrice:'',
  forAuction:false, startPrice:'', bidIncrement:'50', auctionHours:'48', videoUrl:'',
  nameBn:'', packSize:'', stockQty:'', mfdDate:'', expiryDate:'', sku:'',
};

/** Inventory filters for the admin table */
type InvFilter = 'all' | 'low' | 'out' | 'expiring' | 'expired';
const INV_FILTERS: { value: InvFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'low', label: `Low stock (≤${LOW_STOCK})` }, { value: 'out', label: 'Out of stock' },
  { value: 'expiring', label: `Expiring in ${EXPIRY_SOON_DAYS} days` }, { value: 'expired', label: 'Expired' },
];
const INV_PAGE = 50;

const inputCls = (err?: string) => cn(
  'w-full px-3 py-2.5 text-sm border rounded-lg bg-white dark:bg-gray-900',
  'text-gray-900 dark:text-gray-100 placeholder:text-gray-400',
  'focus:outline-none focus:ring-2 focus:ring-forest-500 transition-colors',
  err ? 'border-red-400' : 'border-gray-200 dark:border-gray-700',
);

function Field({ label, required, error, hint, children }: {
  label:string; required?:boolean; error?:string; hint?:string; children:React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint  && !error && <p className="text-[11px] text-gray-400">{hint}</p>}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

// ── Image preview grid ────────────────────────────────────────
function ImagePreviewGrid({ files, onRemove }: { files:File[]; onRemove:(i:number)=>void }) {
  const MAX = 5;
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Species Photos <span className="text-gray-400">({files.length}/{MAX})</span>
        </span>
      </div>
      <div className="grid grid-cols-5 gap-2 mb-2">
        {files.map((file, i) => (
          <div key={i} className="relative aspect-square rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 group">
            <img src={URL.createObjectURL(file)} alt={`Preview ${i+1}`} className="w-full h-full object-cover" />
            <button type="button" onClick={() => onRemove(i)}
              className="absolute inset-0 bg-black/0 group-hover:bg-black/40 flex items-center justify-center transition-all">
              <span className="opacity-0 group-hover:opacity-100 text-white text-lg">✕</span>
            </button>
            {i === 0 && <span className="absolute bottom-0 left-0 right-0 bg-forest-600 text-white text-[9px] text-center py-0.5 font-medium">MAIN</span>}
          </div>
        ))}
        {Array.from({ length: MAX - files.length }).map((_, i) => (
          <div key={`e${i}`} className="aspect-square rounded-lg border-2 border-dashed border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-300 dark:text-gray-600 text-xl">+</div>
        ))}
      </div>
    </div>
  );
}

// ── Payment verification types ────────────────────────────────
interface PendingOrderItem { name:string; quantity:number; unitPrice:number; }
interface PendingOrder {
  id:number; userId:string; username:string; email:string; total:number;
  paymentMethod:string; transactionId:string|null; paymentStatus:string;
  orderStatus:string; createdAt:string; firstName:string; lastName:string;
  phone:string|null; city:string; country:string; items:PendingOrderItem[]|null;
}
interface AuditEntry { id:number; action:string; note:string|null; createdAt:string; adminUsername:string; }

const PAY_STATUS: Record<string,{label:string;cls:string}> = {
  pending_verification: { label:'Pending Verification', cls:'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' },
  paid:                 { label:'Paid',                 cls:'bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300 border-forest-200 dark:border-forest-800' },
  rejected:             { label:'Rejected',             cls:'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800' },
};

function PayStatusBadge({ status }: { status:string }) {
  const c = PAY_STATUS[status] ?? { label:status, cls:'bg-gray-100 text-gray-500 border-gray-200' };
  return <span className={cn('inline-block text-[11px] font-semibold px-2.5 py-1 rounded-full border', c.cls)}>{c.label}</span>;
}

// ─────────────────────────────────────────────────────────────
//  MAIN ADMIN PAGE
// ─────────────────────────────────────────────────────────────
export function AdminPage() {
  const router        = useRouter();
  const { showToast } = useToast();
  const { isAdmin, loading: authLoading } = useAuth();

  // ── Stats ─────────────────────────────────────────────────
  const [stats,        setStats]        = useState<AdminStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  // ── Inventory ─────────────────────────────────────────────
  const [cacti,      setCacti]      = useState<CactusListItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [invLoading, setInvLoading] = useState(true);
  const [invError,   setInvError]   = useState('');
  const [search,     setSearch]     = useState('');
  const [invFilter,  setInvFilter]  = useState<InvFilter>('all');
  const [invShown,   setInvShown]   = useState(INV_PAGE);
  const [deleteId,   setDeleteId]   = useState<number | null>(null);

  // ── Modal ─────────────────────────────────────────────────
  const [modalMode,  setModalMode]  = useState<ModalMode>(null);
  const [editTarget, setEditTarget] = useState<CactusListItem | null>(null);
  const [form,       setForm]       = useState<CactusForm>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof CactusForm,string>>>({});
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [saving,     setSaving]     = useState(false);
  const fileInputRef                = useRef<HTMLInputElement>(null);

  // ── Payment verification ──────────────────────────────────
  const [pendingOrders,  setPendingOrders]  = useState<PendingOrder[]>([]);
  const [pvLoading,      setPvLoading]      = useState(true);
  const [pvError,        setPvError]        = useState('');
  const [pvExpanded,     setPvExpanded]     = useState<number|null>(null);
  const [auditLogs,      setAuditLogs]      = useState<Record<number,AuditEntry[]>>({});
  const [rejectNotes,    setRejectNotes]    = useState<Record<number,string>>({});
  const [acting,         setActing]         = useState<number|null>(null);
  const [processed,      setProcessed]      = useState<Set<number>>(new Set());

  // ── Load stats ────────────────────────────────────────────
  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try { setStats(await adminService.getStats()); }
    catch { /* show zeros */ }
    finally { setStatsLoading(false); }
  }, []);

  // ── Load inventory ────────────────────────────────────────
  const loadInventory = useCallback(async () => {
    setInvLoading(true); setInvError('');
    try {
      // The API sends at most 100 products per page: load every page
      const pageOf = (p: number) => fetch(`/api/cactus?limit=100&page=${p}&sort=category`).then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<{ items: CactusListItem[]; totalPages: number }>;
      });
      const [first, cats] = await Promise.all([pageOf(1), categoryService.getAll()]);
      const rest = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) => pageOf(i + 2)));
      setCacti([first, ...rest].flatMap(p => p.items ?? [])); setCategories(cats);
    } catch (err) { setInvError(err instanceof Error ? err.message : 'Failed'); }
    finally { setInvLoading(false); }
  }, []);

  // ── Load pending payments ─────────────────────────────────
  const loadPendingPayments = useCallback(async () => {
    setPvLoading(true); setPvError('');
    try {
      const res  = await fetch('/api/admin/pending-payments', { credentials:'include' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setPendingOrders(Array.isArray(body) ? body : []);
    } catch (err) { setPvError(err instanceof Error ? err.message : 'Failed to load pending payments'); }
    finally { setPvLoading(false); }
  }, []);

  // ── Stock alerts ("Notify me" counts) and delivery staff ──
  const [alerts,    setAlerts]    = useState<Record<number, number>>({});
  const [stockBusy, setStockBusy] = useState<number | null>(null);
  const [people,    setPeople]    = useState<DeliveryPerson[]>([]);
  const loadAlerts = useCallback(async () => { try { setAlerts(await jsonFetch('/api/admin/stock-alerts')); } catch { /* shown as 0 */ } }, []);
  const loadPeople = useCallback(async () => { try { setPeople(await jsonFetch('/api/admin/delivery-people')); } catch { /* empty list */ } }, []);

  const toggleStock = async (c: CactusListItem) => {
    const next = c.inStock === false;
    setStockBusy(c.id);
    try {
      const r = await jsonFetch<{ notified: number; emailReady: boolean }>(`/api/admin/cactus/${c.id}/stock`, { method: 'POST', json: { inStock: next } });
      setCacti(prev => prev.map(x => (x.id === c.id ? { ...x, inStock: next } : x)));
      const waiting = alerts[c.id] ?? 0;
      if (!next) showToast(`${c.name} marked Out of Stock`, 'info');
      else if (r.notified) showToast(`${c.name} is back in stock. Emailed ${r.notified} waiting customer${r.notified === 1 ? '' : 's'} 🔔`);
      else if (waiting && !r.emailReady) showToast(`${c.name} is in stock, but email isn't set up, so ${waiting} waiting customer(s) were not emailed.`, 'error');
      else showToast(`${c.name} is In Stock`);
      loadAlerts();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change the stock', 'error');
    } finally {
      setStockBusy(null);
    }
  };

  const notifyWaiting = async (c: CactusListItem) => {
    setStockBusy(c.id);
    try {
      const r = await jsonFetch<{ notified: number }>(`/api/admin/cactus/${c.id}/notify-subscribers`, { method: 'POST' });
      showToast(`Emailed ${r.notified} customer${r.notified === 1 ? '' : 's'} about ${c.name} 🔔`);
      loadAlerts();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send the emails', 'error');
    } finally {
      setStockBusy(null);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    loadStats(); loadInventory(); loadPendingPayments(); loadAlerts(); loadPeople();
  }, [isAdmin]);

  const q = search.trim().toLowerCase();
  const filtered = cacti.filter(c => {
    if (q && !(c.name.toLowerCase().includes(q) || c.categoryName.toLowerCase().includes(q) ||
               (c.nameBn ?? '').includes(search.trim()) || (c.sku ?? '').toLowerCase().includes(q))) return false;
    const exp = expiryState(c.expiryDate);
    switch (invFilter) {
      case 'low':      return c.stockQty != null && c.stockQty > 0 && c.stockQty <= LOW_STOCK;
      case 'out':      return c.inStock === false || c.stockQty === 0;
      case 'expiring': return exp === 'soon';
      case 'expired':  return exp === 'expired';
      default:         return true;
    }
  });
  const invCount = (f: InvFilter) => f === 'all' ? cacti.length : cacti.filter(c => {
    const exp = expiryState(c.expiryDate);
    return f === 'low' ? c.stockQty != null && c.stockQty > 0 && c.stockQty <= LOW_STOCK
      : f === 'out' ? c.inStock === false || c.stockQty === 0
      : f === 'expiring' ? exp === 'soon' : exp === 'expired';
  }).length;

  // ── Chart data ────────────────────────────────────────────
  const chartData  = stats?.weeklyChart ?? ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>({day:d,revenue:0,bidCount:0}));
  const maxRevenue = Math.max(...chartData.map(d=>d.revenue), 1);
  const todayDay   = new Date().toLocaleDateString('en-US',{weekday:'short'});

  // ── Image handling ────────────────────────────────────────
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    setImageFiles(prev => [...prev, ...selected].slice(0, 5));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ── Modal helpers ─────────────────────────────────────────
  const openAdd = () => { setEditTarget(null); setForm(EMPTY_FORM); setFormErrors({}); setImageFiles([]); setModalMode('add'); };
  const openEdit = (c: CactusListItem) => {
    setEditTarget(c);
    setForm({ ...EMPTY_FORM, name:c.name, description:c.description??'', categoryId:String(c.categoryId ?? categories.find(cat=>cat.name===c.categoryName)?.id ?? ''), basePrice:String(c.basePrice), forAuction:c.hasAuction,
      nameBn:c.nameBn??'', packSize:c.packSize??'', stockQty:c.stockQty==null?'':String(c.stockQty), mfdDate:'', expiryDate:c.expiryDate??'', sku:c.sku??'' });
    setFormErrors({}); setImageFiles([]); setModalMode('edit');
    // The list has no MFD: read it from the product
    cactusService.getById(c.id).then(d => setForm(f => ({ ...f, mfdDate: d.mfdDate ?? '' }))).catch(() => {});
  };
  const closeModal = () => { setModalMode(null); setEditTarget(null); setImageFiles([]); };

  const validate = () => {
    const errs: typeof formErrors = {};
    if (!form.name.trim()) errs.name = 'Name is required.';
    if (!form.categoryId) errs.categoryId = 'Select a category.';
    if (isNaN(parseFloat(form.basePrice)) || parseFloat(form.basePrice) < 0) errs.basePrice = 'Enter a valid price ≥ 0.';
    if (form.forAuction && isNaN(parseFloat(form.startPrice))) errs.startPrice = 'Starting price required.';
    if (form.stockQty.trim() && !/^\d+$/.test(form.stockQty.trim())) errs.stockQty = 'Enter a whole number (0 or more), or leave empty.';
    if (form.mfdDate && form.expiryDate && form.expiryDate < form.mfdDate) errs.expiryDate = 'Expiry date is before the MFD.';
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('name', form.name.trim()); fd.append('description', form.description.trim());
      fd.append('categoryId', form.categoryId); fd.append('basePrice', form.basePrice);
      fd.append('forAuction', String(form.forAuction));
      fd.append('nameBn', form.nameBn.trim()); fd.append('packSize', form.packSize.trim());
      fd.append('stockQty', form.stockQty.trim()); fd.append('sku', form.sku.trim());
      fd.append('mfdDate', form.mfdDate); fd.append('expiryDate', form.expiryDate);
      if (form.forAuction) {
        fd.append('startPrice', form.startPrice || form.basePrice);
        fd.append('bidIncrement', form.bidIncrement || '50');
        fd.append('auctionHours', form.auctionHours || '48');
      }
      if (form.videoUrl.trim()) fd.append('videoUrl', form.videoUrl.trim());
      imageFiles.forEach(file => fd.append('images', file));
      const url = modalMode==='add' ? '/api/cactus' : `/api/cactus/${editTarget?.id}`;
      const res = await fetch(url, { method: modalMode==='add'?'POST':'PUT', body:fd, credentials:'include' });
      if (!res.ok) throw new Error((await res.json().catch(()=>({}))).error ?? `HTTP ${res.status}`);
      const saved = await res.json().catch(() => ({}));
      showToast(modalMode==='add' ? '🧺 Product added!' : saved.notified ? `Product updated. Emailed ${saved.notified} waiting customer(s) 🔔` : 'Product updated!');
      closeModal(); await Promise.all([loadInventory(), loadStats()]);
    } catch (err) { showToast(err instanceof Error ? err.message : 'Save failed', 'error'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id:number, name:string) => {
    if (!window.confirm(`Delete "${name}"?`)) return;
    setDeleteId(id);
    try {
      const res = await fetch(`/api/cactus/${id}`, { method:'DELETE', credentials:'include' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Delete failed');
      setCacti(prev => prev.filter(c => c.id !== id));
      showToast(body.archived ? `"${name}" is in past orders, so it was hidden from the shop.` : `"${name}" deleted.`); loadStats();
    } catch (err) { showToast(err instanceof Error ? err.message : 'Delete failed', 'error'); }
    finally { setDeleteId(null); }
  };

  // ── Payment verification handlers ─────────────────────────
  const loadAudit = async (orderId: number) => {
    try {
      const res  = await fetch(`/api/admin/payment-audit/${orderId}`, { credentials:'include' });
      const body = await res.json();
      if (res.ok) setAuditLogs(prev => ({ ...prev, [orderId]: body }));
    } catch { /* non-fatal */ }
  };

  const togglePvExpand = (id: number) => {
    if (pvExpanded === id) { setPvExpanded(null); return; }
    setPvExpanded(id); loadAudit(id);
  };

  const handleVerify = async (orderId:number, action:'approved'|'rejected') => {
    const note = rejectNotes[orderId]?.trim();
    if (action === 'rejected' && !note) { alert('Please enter a rejection reason.'); return; }
    if (!window.confirm(action==='approved' ? `Approve payment for order #${orderId}?` : `Reject payment for order #${orderId}?`)) return;
    setActing(orderId);
    try {
      const res = await fetch('/api/admin/verify-payment', {
        method:'POST', credentials:'include',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ orderId, action, note }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setProcessed(prev => new Set([...prev, orderId]));
      showToast(action==='approved' ? `✅ Order #${orderId} approved!` : `❌ Order #${orderId} rejected.`);
      setTimeout(() => {
        setPendingOrders(prev => prev.filter(o => o.id !== orderId));
        setProcessed(prev => { const s=new Set(prev); s.delete(orderId); return s; });
      }, 2000);
    } catch (err) { showToast(err instanceof Error ? err.message : 'Action failed', 'error'); }
    finally { setActing(null); }
  };

  // ── Access guard (the API enforces this too; this just avoids a broken page)
  if (authLoading) {
    return (
      <div className="py-20 text-center">
        <span className="inline-block w-6 h-6 border-2 border-forest-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto text-center py-20">
        <p className="text-5xl mb-4">🔒</p>
        <h1 className="font-display text-2xl text-forest-600 dark:text-white mb-2">Admins only</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
          Log in with an admin account to manage the store.
        </p>
        <button onClick={() => router.push('/home')}
          className="px-6 py-3 bg-forest-600 text-white rounded-xl font-medium hover:bg-forest-700 transition-colors">
          Back to Home
        </button>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────
  //  RENDER
  // ─────────────────────────────────────────────────────────
  return (
    <div className="max-w-7xl mx-auto space-y-6">

      {/* ── Header ──────────────────────────────────────────── */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="font-display text-3xl text-forest-600 dark:text-white">Admin Dashboard</h1>
          <p className="text-sm text-gray-400 dark:text-gray-500 mt-0.5">Orders, deliveries, inventory, auctions and payments.</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={() => { loadStats(); loadInventory(); loadPendingPayments(); loadAlerts(); loadPeople(); }}
            className="flex items-center gap-1.5 px-4 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
            ↺ Refresh
          </button>
          <button onClick={openAdd}
            className="flex items-center gap-1.5 px-4 py-2 bg-forest-600 hover:bg-forest-700 text-white text-sm font-semibold rounded-lg transition-colors">
            + Add Product
          </button>
        </div>
      </div>

      {/* ── Stat cards + Revenue chart ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 2×2 stat grid */}
        <div className="grid grid-cols-2 gap-4">
          {/* Total Species — green accent */}
          <div className="bg-forest-600 rounded-xl p-5 flex flex-col justify-between min-h-[140px]">
            <div className="flex items-start justify-between">
              <p className="text-xs font-bold text-forest-100 uppercase tracking-widest">Total Products</p>
              <span className="text-2xl opacity-80">🧺</span>
            </div>
            {statsLoading ? <div className="h-10 w-16 bg-forest-500 rounded animate-pulse mt-2" />
              : <p className="font-display text-5xl text-white mt-1">{stats?.totalSpecies ?? 0}</p>}
            <p className="text-sm text-forest-200 mt-1">{cacti.filter(c=>!c.hasAuction).length} buy-now</p>
          </div>
          {/* Live Auctions */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 flex flex-col justify-between min-h-[140px]">
            <div className="flex items-start justify-between">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Live Auctions</p>
              <span className="text-2xl opacity-60">🔨</span>
            </div>
            {statsLoading ? <div className="h-10 w-12 bg-gray-100 dark:bg-gray-800 rounded animate-pulse mt-2" />
              : <p className="font-display text-5xl text-gray-900 dark:text-white mt-1">{stats?.liveAuctions ?? 0}</p>}
            <p className="text-sm text-forest-600 dark:text-forest-400 mt-1">active right now</p>
          </div>
          {/* Bids Today */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 flex flex-col justify-between min-h-[140px]">
            <div className="flex items-start justify-between">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Bids Today</p>
              <span className="text-2xl opacity-60">💰</span>
            </div>
            {statsLoading ? <div className="h-10 w-12 bg-gray-100 dark:bg-gray-800 rounded animate-pulse mt-2" />
              : <p className="font-display text-5xl text-gray-900 dark:text-white mt-1">{stats?.bidsToday ?? 0}</p>}
            <p className="text-sm text-forest-600 dark:text-forest-400 mt-1">{formatPrice((stats?.bidsTodayValue??0))} total value</p>
          </div>
          {/* Registered Bidders */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 flex flex-col justify-between min-h-[140px]">
            <div className="flex items-start justify-between">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Registered Bidders</p>
              <span className="text-2xl opacity-60">👤</span>
            </div>
            {statsLoading ? <div className="h-10 w-12 bg-gray-100 dark:bg-gray-800 rounded animate-pulse mt-2" />
              : <p className="font-display text-5xl text-gray-900 dark:text-white mt-1">{stats?.uniqueBidders ?? 0}</p>}
            <p className="text-sm text-forest-600 dark:text-forest-400 mt-1">all time</p>
          </div>
        </div>

        {/* Revenue chart */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 flex flex-col">
          <div className="flex items-start justify-between mb-1">
            <div>
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">Weekly Auction Revenue</p>
              <p className="text-xs text-gray-400 mt-0.5">Past 7 days</p>
            </div>
            <div className="text-right">
              <p className="font-display text-xl text-gray-900 dark:text-white">{formatPrice(chartData.reduce((s,d)=>s+d.revenue,0))}</p>
              <p className="text-xs text-gray-400">total this week</p>
            </div>
          </div>
          <div className="flex items-end gap-2 flex-1 min-h-[120px] mt-4">
            {statsLoading
              ? [62,45,75,50,90,80,65].map((h,i)=><div key={i} className="flex-1 rounded-t bg-gray-100 dark:bg-gray-800 animate-pulse" style={{height:`${h}%`}}/>)
              : chartData.map(({day,revenue,bidCount})=>{
                  const pct=Math.max(Math.round((revenue/maxRevenue)*100),revenue>0?4:0);
                  const isToday=day===todayDay;
                  return (
                    <div key={day} className="flex flex-col items-center gap-1 flex-1 group">
                      <div className="relative w-full flex items-end" style={{height:'100%'}}>
                        <div title={`${day}: ${formatPrice(revenue)} (${bidCount} bids)`}
                          style={{height:pct>0?`${pct}%`:'3px'}}
                          className={cn('w-full rounded-t transition-all duration-500 cursor-pointer',isToday?'bg-terracotta-400 hover:bg-terracotta-500':'bg-forest-400 dark:bg-forest-600 hover:bg-forest-500')}/>
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:flex flex-col items-center pointer-events-none z-10">
                          <div className="bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-[10px] font-medium px-2 py-1 rounded whitespace-nowrap shadow">
                            {formatPrice(revenue)} · {bidCount} bid{bidCount!==1?'s':''}
                          </div>
                          <div className="w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900 dark:border-t-white"/>
                        </div>
                      </div>
                      <span className={cn('text-[10px]',isToday?'text-terracotta-500 dark:text-terracotta-400 font-bold':'text-gray-400')}>{day}</span>
                    </div>
                  );
                })
            }
          </div>
        </div>
      </div>

      {/* ── Orders (live) ───────────────────────────────────── */}
      <OrdersPanel people={people} />

      {/* ── Sellers (marketplace) ───────────────────────────── */}
      <SellersPanel />

      {/* ── Inventory table ──────────────────────────────────── */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-xl text-gray-900 dark:text-white">Inventory</h2>
            {!invLoading && (
              <span className="text-xs bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 px-2.5 py-1 rounded-full font-medium">
                {filtered.length} items
              </span>
            )}
          </div>
          <input type="text" value={search} onChange={e=>{ setSearch(e.target.value); setInvShown(INV_PAGE); }}
            placeholder="Search name, বাংলা, SKU…"
            className="w-56 px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-forest-500"/>
        </div>
        <div className="flex gap-2 flex-wrap px-5 py-3 border-b border-gray-100 dark:border-gray-800">
          {INV_FILTERS.map(f => (
            <button key={f.value} onClick={() => { setInvFilter(f.value); setInvShown(INV_PAGE); }}
              className={cn('px-3 py-1 rounded-full text-xs font-semibold border transition-colors',
                invFilter === f.value ? 'bg-forest-600 border-forest-600 text-white'
                  : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-forest-400')}>
              {f.label} <span className="opacity-70">({invCount(f.value)})</span>
            </button>
          ))}
        </div>
        {invError && <div className="px-5 py-3 bg-red-50 dark:bg-red-950 border-b border-red-100 text-sm text-red-600 dark:text-red-400 flex items-center justify-between">⚠️ {invError}<button onClick={loadInventory} className="underline text-xs">Retry</button></div>}
        {invLoading ? (
          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {[1,2,3,4].map(i=>(
              <div key={i} className="flex items-center gap-4 px-5 py-4">
                <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-800 animate-pulse flex-shrink-0"/>
                <div className="flex-1 space-y-2"><div className="h-3.5 w-40 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"/><div className="h-2.5 w-24 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"/></div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center"><p className="text-4xl mb-3 opacity-30">🧺</p><p className="text-gray-400 text-sm">{search?`No products match "${search}"`:'No products yet — add one!'}</p></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800/60">
                <tr>
                  {['Name','Category','Price','Qty','Expiry','Auction','Stock','Actions'].map(h=>(
                    <th key={h} className={cn('px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider',h==='Price'||h==='Qty'?'text-right':h==='Auction'?'text-center':'text-left')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filtered.slice(0, invShown).map(c=>(
                  <tr key={c.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg flex-shrink-0 overflow-hidden bg-forest-50 dark:bg-forest-950 flex items-center justify-center">
                          {c.thumbnailUrl?<img src={c.thumbnailUrl} alt="" className="w-full h-full object-cover"/>:<span>{categoryEmoji(c.categoryName, c.name)}</span>}
                        </div>
                        <div>
                          <p className="font-medium text-gray-900 dark:text-white">{c.name}{c.packSize && <span className="ml-1.5 text-[11px] font-normal text-gray-400">{c.packSize}</span>}</p>
                          <p className="text-[11px] text-gray-400 line-clamp-1 max-w-[200px]">
                            {c.nameBn && <span lang="bn">{c.nameBn}</span>}{c.nameBn && c.sku && ' · '}{c.sku}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3"><Badge variant="success">{c.categoryName}</Badge></td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900 dark:text-white">{formatPrice(Number(c.basePrice))}</td>
                    <td className={cn('px-4 py-3 text-right font-semibold tabular-nums',
                      c.stockQty === 0 ? 'text-red-600' : c.stockQty != null && c.stockQty <= LOW_STOCK ? 'text-amber-600' : 'text-gray-700 dark:text-gray-300')}>
                      {c.stockQty ?? <span className="text-xs text-gray-300 dark:text-gray-600">—</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {c.expiryDate ? (() => {
                        const exp = expiryState(c.expiryDate);
                        return <span className={cn('text-xs', exp === 'expired' ? 'font-bold text-red-600' : exp === 'soon' ? 'font-bold text-amber-600' : 'text-gray-500 dark:text-gray-400')}>
                          {formatDate(c.expiryDate)}{exp === 'expired' ? ' · expired' : ''}
                        </span>;
                      })() : <span className="text-xs text-gray-300 dark:text-gray-600">—</span>}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {c.hasAuction?<Badge variant="danger" pulse>Live</Badge>:<Badge variant="outline">Buy Now</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <button onClick={()=>toggleStock(c)} disabled={stockBusy===c.id} role="switch" aria-checked={c.inStock!==false}
                          title={c.inStock!==false ? 'Click to mark Out of Stock' : 'Click to mark In Stock (emails everyone waiting)'}
                          className={cn('inline-flex items-center gap-2 pl-1 pr-2.5 h-7 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors disabled:opacity-50',
                            c.inStock!==false ? 'bg-forest-100 dark:bg-forest-900 text-forest-700 dark:text-forest-300' : 'bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300')}>
                          <span className={cn('w-5 h-5 rounded-full shadow transition-colors', c.inStock!==false ? 'bg-forest-600' : 'bg-white dark:bg-gray-400')} />
                          {c.inStock!==false ? 'In Stock' : 'Out of Stock'}
                        </button>
                        {(alerts[c.id] ?? 0) > 0 && (
                          <button onClick={()=>notifyWaiting(c)} disabled={c.inStock===false || stockBusy===c.id}
                            title={c.inStock===false ? 'Mark it In Stock first' : 'Email everyone waiting for it'}
                            className="text-[11px] font-semibold text-terracotta-600 dark:text-terracotta-400 hover:underline disabled:text-gray-400 disabled:no-underline whitespace-nowrap">
                            🔔 {alerts[c.id]} waiting{c.inStock!==false ? ' · Notify' : ''}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button onClick={()=>router.push(`/product/${c.id}`)} title="View"
                          className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 transition-colors">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                        </button>
                        <button onClick={()=>openEdit(c)} title="Edit"
                          className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-forest-50 dark:hover:bg-forest-900 hover:border-forest-300 text-gray-500 hover:text-forest-600 transition-colors">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                        </button>
                        <button onClick={()=>handleDelete(c.id,c.name)} disabled={deleteId===c.id} title="Delete"
                          className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-red-50 dark:hover:bg-red-950 hover:border-red-300 text-gray-500 hover:text-red-500 transition-colors disabled:opacity-40">
                          {deleteId===c.id
                            ? <span className="w-3.5 h-3.5 block border-2 border-current border-t-transparent rounded-full animate-spin"/>
                            : <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                          }
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > invShown && (
              <div className="px-5 py-4 border-t border-gray-100 dark:border-gray-800 flex items-center justify-center gap-3 text-sm">
                <span className="text-gray-400">Showing {invShown} of {filtered.length}</span>
                <button onClick={() => setInvShown(n => n + INV_PAGE * 2)} className="px-4 py-1.5 rounded-lg border border-forest-300 text-forest-700 dark:text-forest-300 font-semibold hover:bg-forest-50 dark:hover:bg-forest-950">Show more</button>
                <button onClick={() => setInvShown(filtered.length)} className="text-xs text-gray-400 underline">Show all</button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ════════════════════════════════════════════════════════
          PAYMENT VERIFICATION SECTION
      ════════════════════════════════════════════════════════ */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800 bg-amber-50 dark:bg-amber-950/30">
          <div className="flex items-center gap-3">
            <span className="text-xl">🔍</span>
            <div>
              <h2 className="font-display text-xl text-gray-900 dark:text-white">Payment Verification</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Manually verify Google Pay / UPI transactions</p>
            </div>
            {pendingOrders.length > 0 && (
              <span className="bg-amber-500 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                {pendingOrders.length} pending
              </span>
            )}
          </div>
          <button onClick={loadPendingPayments}
            className="px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
            ↺ Refresh
          </button>
        </div>

        {/* Error */}
        {pvError && (
          <div className="px-5 py-3 bg-red-50 dark:bg-red-950 text-sm text-red-600 dark:text-red-400 flex items-center justify-between border-b border-red-100 dark:border-red-900">
            ⚠️ {pvError}
            <button onClick={loadPendingPayments} className="underline text-xs">Retry</button>
          </div>
        )}

        {/* Loading */}
        {pvLoading && (
          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {[1,2].map(i=>(
              <div key={i} className="flex items-center gap-4 px-5 py-5">
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-48 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"/>
                  <div className="h-3 w-32 bg-gray-100 dark:bg-gray-800 rounded animate-pulse"/>
                </div>
                <div className="h-8 w-24 bg-gray-100 dark:bg-gray-800 rounded-lg animate-pulse"/>
              </div>
            ))}
          </div>
        )}

        {/* Empty */}
        {!pvLoading && pendingOrders.length === 0 && (
          <div className="py-16 text-center">
            <p className="text-4xl mb-3">✅</p>
            <p className="font-medium text-gray-500 dark:text-gray-400">No pending payments</p>
            <p className="text-sm text-gray-400 mt-1">All Google Pay orders have been verified.</p>
          </div>
        )}

        {/* Pending orders list */}
        {!pvLoading && pendingOrders.map(order => {
          const isExpanded = pvExpanded === order.id;
          const isDone     = processed.has(order.id);
          return (
            <div key={order.id} className={cn('border-b border-gray-100 dark:border-gray-800 last:border-0 transition-all', isDone && 'opacity-50')}>

              {/* Row */}
              <div className="flex items-center gap-4 px-5 py-4 flex-wrap">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-mono text-sm font-semibold text-gray-900 dark:text-white">
                      AG-{String(order.id).padStart(6,'0')}
                    </span>
                    <PayStatusBadge status={order.paymentStatus}/>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {order.firstName} {order.lastName}
                    <span className="text-gray-300 dark:text-gray-600 mx-1">·</span>
                    {order.email}
                  </p>
                  <div className="flex items-center gap-4 mt-1 flex-wrap">
                    <span className="text-sm font-semibold text-forest-700 dark:text-forest-400">{formatPrice(order.total)}</span>
                    <span className="text-xs text-gray-400">{new Date(order.createdAt).toLocaleString()}</span>
                    {order.transactionId && (
                      <span className="text-xs font-mono bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded text-gray-600 dark:text-gray-400">
                        UTR: {order.transactionId}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button onClick={()=>togglePvExpand(order.id)}
                    className="px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                    {isExpanded?'Hide ▲':'Details ▼'}
                  </button>
                  <button onClick={()=>handleVerify(order.id,'approved')} disabled={!!acting||isDone}
                    className="px-4 py-1.5 text-xs font-semibold bg-forest-600 hover:bg-forest-700 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center gap-1.5">
                    {acting===order.id?<span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"/>:'✓'}
                    Approve
                  </button>
                  <button onClick={()=>handleVerify(order.id,'rejected')} disabled={!!acting||isDone}
                    className="px-4 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg transition-colors">
                    ✕ Reject
                  </button>
                </div>
              </div>

              {/* Expanded details */}
              {isExpanded && (
                <div className="px-5 pb-5 bg-gray-50 dark:bg-gray-800/40 border-t border-gray-100 dark:border-gray-800">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4">

                    {/* Customer + payment details */}
                    <div className="flex flex-col gap-3">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Customer Details</p>
                      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 flex flex-col gap-2 text-sm">
                        {[
                          { label:'Name',    value:`${order.firstName} ${order.lastName}` },
                          { label:'Email',   value:order.email },
                          { label:'Phone',   value:order.phone??'—' },
                          { label:'City',    value:`${order.city}, ${order.country}` },
                        ].map(({label,value})=>(
                          <div key={label} className="flex items-start justify-between gap-2">
                            <span className="text-gray-400 dark:text-gray-500 flex-shrink-0">{label}</span>
                            <span className="text-gray-900 dark:text-white text-right">{value}</span>
                          </div>
                        ))}
                      </div>

                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Payment Details</p>
                      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 flex flex-col gap-2 text-sm">
                        {[
                          { label:'Method',  value:'Google Pay / UPI' },
                          { label:'Amount',  value:`${formatPrice(order.total)}` },
                        ].map(({label,value})=>(
                          <div key={label} className="flex items-start justify-between gap-2">
                            <span className="text-gray-400 dark:text-gray-500 flex-shrink-0">{label}</span>
                            <span className="text-gray-900 dark:text-white text-right">{value}</span>
                          </div>
                        ))}
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-gray-400 dark:text-gray-500 flex-shrink-0">Transaction ID</span>
                          <span className={cn('text-right font-mono text-xs px-1.5 py-0.5 rounded', order.transactionId?'bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white':'text-red-500')}>
                            {order.transactionId ?? '⚠️ Not provided'}
                          </span>
                        </div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-gray-400 dark:text-gray-500 flex-shrink-0">Status</span>
                          <PayStatusBadge status={order.paymentStatus}/>
                        </div>
                      </div>
                    </div>

                    {/* Items + rejection note + audit */}
                    <div className="flex flex-col gap-3">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Order Items</p>
                      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 flex flex-col gap-2">
                        {(order.items??[]).map((item,i)=>(
                          <div key={i} className="flex items-center justify-between text-sm">
                            <span className="text-gray-700 dark:text-gray-300">{item.name} <span className="text-gray-400">×{item.quantity}</span></span>
                            <span className="font-medium text-gray-900 dark:text-white">{formatPrice((item.quantity*item.unitPrice))}</span>
                          </div>
                        ))}
                        {(!order.items||order.items.length===0) && <p className="text-sm text-gray-400">No items found</p>}
                      </div>

                      {/* Rejection reason */}
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                          Rejection Reason <span className="normal-case font-normal text-gray-300">(required if rejecting)</span>
                        </p>
                        <textarea rows={2} placeholder="e.g. Transaction ID not found in bank records…"
                          value={rejectNotes[order.id]??''}
                          onChange={e=>setRejectNotes(prev=>({...prev,[order.id]:e.target.value}))}
                          className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-forest-500 resize-none"/>
                      </div>

                      {/* Audit log */}
                      {auditLogs[order.id] && auditLogs[order.id].length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Audit Log</p>
                          <div className="flex flex-col gap-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-3">
                            {auditLogs[order.id].map(entry=>(
                              <div key={entry.id} className="flex items-start gap-2 text-xs">
                                <span className={cn('font-bold mt-0.5',entry.action==='approved'?'text-forest-600 dark:text-forest-400':'text-red-500')}>
                                  {entry.action==='approved'?'✓':'✕'}
                                </span>
                                <span className="font-medium text-gray-700 dark:text-gray-300 capitalize">{entry.action}</span>
                                <span className="text-gray-400">by <span className="font-medium">{entry.adminUsername}</span></span>
                                <span className="text-gray-300 dark:text-gray-600 ml-auto">{new Date(entry.createdAt).toLocaleString()}</span>
                                {entry.note && <span className="text-gray-500 col-span-full">· {entry.note}</span>}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {isDone && (
                        <div className="p-3 bg-forest-50 dark:bg-forest-950 border border-forest-100 dark:border-forest-900 rounded-lg text-sm text-forest-700 dark:text-forest-300 font-medium text-center">
                          ✓ Action completed — removing from queue…
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Delivery staff ───────────────────────────────────── */}
      <DeliveryStaffPanel people={people} reload={loadPeople} />

      {/* ════════════════════════════════════════════════════════
          ADD / EDIT MODAL
      ════════════════════════════════════════════════════════ */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={e=>{ if(e.target===e.currentTarget) closeModal(); }}>
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col">

            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
              <div>
                <h2 className="font-display text-xl text-gray-900 dark:text-white">
                  {modalMode==='add' ? '🧺 Add New Product' : `Edit "${editTarget?.name}"`}
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  {modalMode==='add' ? 'Fill in the details to list a new product.' : 'Update the product information below.'}
                </p>
              </div>
              <button onClick={closeModal}
                className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-lg">✕</button>
            </div>

            <div className="overflow-y-auto flex-1 px-6 py-5 flex flex-col gap-5">
              <Field label="Name" required error={formErrors.name}>
                <input type="text" placeholder="e.g. Gobindobhog Rice" value={form.name}
                  onChange={e=>setForm({...form,name:e.target.value})} className={inputCls(formErrors.name)}/>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Name in Bengali (বাংলা নাম)">
                  <input type="text" lang="bn" placeholder="গোবিন্দভোগ চাল" value={form.nameBn}
                    onChange={e=>setForm({...form,nameBn:e.target.value})} className={inputCls()}/>
                </Field>
                <Field label="Pack size">
                  <input type="text" placeholder="1 kg, 500 ml, 1 pc" value={form.packSize}
                    onChange={e=>setForm({...form,packSize:e.target.value})} className={inputCls()}/>
                </Field>
                <Field label="Stock quantity" error={formErrors.stockQty} hint="0 = out of stock. Empty = not counted.">
                  <input type="number" min="0" step="1" placeholder="45" value={form.stockQty}
                    onChange={e=>setForm({...form,stockQty:e.target.value})} className={inputCls(formErrors.stockQty)}/>
                </Field>
                <Field label="SKU / product code">
                  <input type="text" placeholder="MART-01020" value={form.sku}
                    onChange={e=>setForm({...form,sku:e.target.value.toUpperCase()})} className={inputCls()}/>
                </Field>
                <Field label="MFD (manufactured)">
                  <input type="date" value={form.mfdDate}
                    onChange={e=>setForm({...form,mfdDate:e.target.value})} className={inputCls()}/>
                </Field>
                <Field label="Expiry date" error={formErrors.expiryDate}>
                  <input type="date" value={form.expiryDate}
                    onChange={e=>setForm({...form,expiryDate:e.target.value})} className={inputCls(formErrors.expiryDate)}/>
                </Field>
              </div>

              <div>
                <ImagePreviewGrid files={imageFiles} onRemove={i=>setImageFiles(prev=>prev.filter((_,idx)=>idx!==i))}/>
                <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFileSelect}/>
                <button type="button" onClick={()=>fileInputRef.current?.click()} disabled={imageFiles.length>=5}
                  className={cn('w-full py-2.5 border-2 border-dashed rounded-lg text-sm font-medium transition-colors',
                    imageFiles.length>=5
                      ? 'border-gray-200 dark:border-gray-700 text-gray-300 dark:text-gray-600 cursor-not-allowed'
                      : 'border-forest-300 dark:border-forest-700 text-forest-600 dark:text-forest-400 hover:bg-forest-50 dark:hover:bg-forest-950 cursor-pointer')}>
                  {imageFiles.length>=5 ? '5/5 photos uploaded' : '+ Upload Photos'}
                </button>
                {modalMode==='edit' && <p className="text-[11px] text-gray-400 mt-1">Leave empty to keep existing photos.</p>}
              </div>

              <Field label="Category" required error={formErrors.categoryId}>
                <select value={form.categoryId} onChange={e=>setForm({...form,categoryId:e.target.value})} className={inputCls(formErrors.categoryId)}>
                  <option value="">Select a category…</option>
                  {categories.map(cat=><option key={cat.id} value={cat.id}>{cat.name}</option>)}
                </select>
              </Field>

              <Field label="Description" hint="Optional: variety, origin, ingredients, how to use or store it.">
                <textarea rows={3} placeholder="Fragrant short-grain rice from Bardhaman, ideal for payesh and pulao…"
                  value={form.description} onChange={e=>setForm({...form,description:e.target.value})}
                  className={inputCls()+' resize-none'}/>
              </Field>

              <Field label="Price (₹)" required error={formErrors.basePrice}>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">₹</span>
                  <input type="number" min="0" step="1" placeholder="499" value={form.basePrice}
                    onChange={e=>setForm({...form,basePrice:e.target.value})}
                    className={cn(inputCls(formErrors.basePrice),'pl-7')}/>
                </div>
              </Field>

              <Field label="Care Guide Video URL" hint="YouTube embed URL (optional)">
                <input type="url" placeholder="https://www.youtube.com/embed/..." value={form.videoUrl}
                  onChange={e=>setForm({...form,videoUrl:e.target.value})} className={inputCls()}/>
              </Field>

              {/* Auction toggle */}
              <div className="flex flex-col gap-3">
                <div onClick={()=>setForm({...form,forAuction:!form.forAuction})}
                  className={cn('flex items-center justify-between p-4 rounded-xl border-2 cursor-pointer transition-all',
                    form.forAuction?'border-red-400 bg-red-50 dark:bg-red-950':'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800')}>
                  <div>
                    <p className={cn('text-sm font-semibold',form.forAuction?'text-red-700 dark:text-red-300':'text-gray-700 dark:text-gray-300')}>🔨 Enable Live Auction</p>
                    <p className={cn('text-xs mt-0.5',form.forAuction?'text-red-500':'text-gray-400')}>
                      {form.forAuction?'This product will be listed for bidding.':'Toggle on to list for auction instead of direct purchase.'}
                    </p>
                  </div>
                  <div className={cn('w-11 h-6 rounded-full relative transition-colors flex-shrink-0',form.forAuction?'bg-red-500':'bg-gray-300 dark:bg-gray-600')}>
                    <div className={cn('absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform',form.forAuction?'translate-x-5':'translate-x-0.5')}/>
                  </div>
                </div>
                {form.forAuction && (
                  <div className="grid grid-cols-3 gap-3 p-4 border border-red-100 dark:border-red-900 rounded-xl bg-white dark:bg-gray-900">
                    <Field label="Starting Bid (₹)" required error={formErrors.startPrice}>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs">₹</span>
                        <input type="number" min="0" step="1" placeholder="499" value={form.startPrice}
                          onChange={e=>setForm({...form,startPrice:e.target.value})}
                          className={cn(inputCls(formErrors.startPrice),'pl-6 text-xs py-2')}/>
                      </div>
                    </Field>
                    <Field label="Increment (₹)">
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs">₹</span>
                        <input type="number" min="1" step="1" placeholder="50" value={form.bidIncrement}
                          onChange={e=>setForm({...form,bidIncrement:e.target.value})}
                          className={cn(inputCls(),'pl-6 text-xs py-2')}/>
                      </div>
                    </Field>
                    <Field label="Duration (hrs)" error={formErrors.auctionHours}>
                      <input type="number" min="1" max="168" step="1" placeholder="48" value={form.auctionHours}
                        onChange={e=>setForm({...form,auctionHours:e.target.value})}
                        className={cn(inputCls(formErrors.auctionHours),'text-xs py-2')}/>
                    </Field>
                    <p className="col-span-3 text-[11px] text-gray-400">Auction ends in {form.auctionHours||'?'} hours from now.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 dark:border-gray-800 flex-shrink-0 bg-gray-50 dark:bg-gray-800/50 rounded-b-2xl">
              <p className="text-xs text-gray-400">
                {modalMode==='add'&&imageFiles.length===0&&<span className="text-amber-500">⚠ No photos selected</span>}
                {imageFiles.length>0&&<span className="text-forest-600 dark:text-forest-400">{imageFiles.length} photo{imageFiles.length>1?'s':''} ready</span>}
              </p>
              <div className="flex items-center gap-3">
                <button onClick={closeModal}
                  className="px-4 py-2 text-sm font-medium border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                  Cancel
                </button>
                <button onClick={handleSave} disabled={saving}
                  className="px-5 py-2 bg-forest-600 hover:bg-forest-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2">
                  {saving
                    ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"/>Saving…</>
                    : modalMode==='add' ? '🧺 Add Product' : 'Save Changes'
                  }
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
