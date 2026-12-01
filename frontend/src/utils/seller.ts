// Shared types and text for the seller marketplace (Sell on Amar Gram,
// Seller Dashboard and the admin's Sellers panel).
import type { SellerStatus } from '../context/AuthContext';

export interface Seller {
  id: number; status: SellerStatus; statusNote: string | null;
  shopName: string; shopDescription: string | null; businessType: BusinessType;
  categoriesNote: string | null; sellsFood: boolean;
  ownerName: string; phone: string; email: string;
  addressLine1: string; addressLine2: string | null; city: string; state: string; pincode: string;
  pan: string; gstin: string | null; fssaiNumber: string | null;
  bankAccountName: string; bankAccountNumber: string; bankIfsc: string; upiId: string | null;
  commissionRate: number; createdAt: string; approvedAt: string | null; updatedAt: string;
  username?: string; accountEmail?: string; productCount?: number; pendingProducts?: number;
}

export type BusinessType = 'individual' | 'proprietorship' | 'partnership' | 'company' | 'farmer_group';
export const BUSINESS_TYPES: { value: BusinessType; label: string }[] = [
  { value: 'individual',     label: 'Individual / home business' },
  { value: 'proprietorship', label: 'Sole proprietorship (shop)' },
  { value: 'partnership',    label: 'Partnership / LLP' },
  { value: 'company',        label: 'Private / public company' },
  { value: 'farmer_group',   label: 'Farmer group / FPO / co-operative' },
];

export const SELLER_STATUS: Record<SellerStatus, { label: string; cls: string }> = {
  pending:   { label: 'Waiting for approval', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  approved:  { label: 'Approved',             cls: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300' },
  rejected:  { label: 'Needs changes',        cls: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
  suspended: { label: 'Suspended',            cls: 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
};

export const REVIEW_STATUS = {
  pending:  { label: 'In review', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  approved: { label: 'Live',      cls: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300' },
  rejected: { label: 'Rejected',  cls: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
} as const;

export const pct = (rate: number) => `${Math.round(rate * 1000) / 10}%`;

/** The rules a seller accepts when applying. Have them checked by a lawyer / CA before going live. */
export const SELLER_TERMS: string[] = [
  'I will sell only genuine, legal products that I own or am allowed to sell. No counterfeit, banned, expired or unsafe goods.',
  'Product names, photos, prices, pack sizes, MFD and expiry dates I enter are true and match what the customer receives.',
  'Food products are stored, packed and labelled as required by FSSAI, and my FSSAI licence / registration stays valid.',
  'Prices include all taxes. I will issue a proper tax invoice where GST applies and file my own GST and income tax returns.',
  'Amar Gram collects the payment from customers and pays me the sale amount minus the agreed commission, after the order is delivered.',
  'Amar Gram may deduct TCS (GST) / TDS (Income Tax) on my sales where the law requires and will share the details for my returns.',
  'I will keep my stock up to date and pack orders quickly so Amar Gram can pick them up and deliver them.',
  'Amar Gram reviews every product before it is shown and may hide products or suspend my account for complaints, wrong information or rule breaks.',
  'Customer details are used only to fulfil orders and are never shared, sold or used for other marketing.',
];
