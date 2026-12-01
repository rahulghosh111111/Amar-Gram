// src/types/index.ts

export interface Category {
  id:            number;
  name:          string;
  nameBn?:       string | null;   // Bengali name
  description:   string | null;
  productCount?: number;
}

/** Grocery fields from the inventory sheet (all optional: products added by hand may leave them empty) */
export interface GroceryFields {
  nameBn?:     string | null;   // Bengali product name
  packSize?:   string | null;   // "1 kg", "500 ml", "1 pc"
  stockQty?:   number | null;   // units on the shelf; null = not counted
  sku?:        string | null;   // "MART-00001"
  expiryDate?: string | null;   // YYYY-MM-DD
}

export interface MediaItem {
  id:        number;
  type:      'Image' | 'Video';
  url:       string;
  sortOrder: number;
}

export interface AuctionInfo {
  id:           number;
  cactusId:     number;
  startPrice:   number;
  currentPrice: number;
  bidIncrement: number;
  endsAt:       string;
  isActive:     boolean;
  totalBids:    number;
}

// List item returned by GET /api/cactus (paginated list)
/** Products from other shops (marketplace). sellerId null = Amar Gram's own product. */
export interface SellerInfo {
  sellerId?:   number | null;
  sellerName?: string | null;
}

export interface CactusListItem extends GroceryFields, SellerInfo {
  id:           number;
  name:         string;
  description:  string | null;
  categoryName: string;
  categoryId:   number;
  basePrice:    number;
  sponsored?:   boolean;   // a seller paid to show it first (ad)
  inStock:      boolean;   // false = admin marked it Out of Stock
  thumbnailUrl: string | null;
  rating:       number;    // 0–5, default 0
  ratingCount:  number;    // total number of ratings
}

// Full detail returned by GET /api/cactus/:id
export interface CactusDetail extends GroceryFields, SellerInfo {
  sellerCity?:   string | null;
  sellerState?:  string | null;
  reviewStatus?: 'pending' | 'approved' | 'rejected';
  reviewNote?:   string | null;
  mfdDate?:        string | null;   // YYYY-MM-DD
  categoryNameBn?: string | null;
  archived?:       boolean;
  id:           number;
  name:         string;
  description:  string | null;
  categoryId:   number;
  categoryName: string;
  basePrice:    number;
  inStock:      boolean;
  createdAt:    string;
  rating:       number;
  ratingCount:  number;
  media:        MediaItem[];
  auction:      AuctionInfo | null;
}

export interface BidHistory {
  id:       number;
  username: string;
  amount:   number;
  placedAt: string;
}

export interface PagedResult<T> {
  items:      T[];
  totalCount: number;
  page:       number;
  pageSize:   number;
  totalPages: number;
}

export interface PlaceBidPayload {
  cactusId: number;
  userId:   string;
  amount:   number;
}
