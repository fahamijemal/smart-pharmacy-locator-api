// ─── Core Domain Types ──────────────────────────────────────────────────────

export interface User {
  id: string;
  auth_id: string;
  email: string;
  phone?: string;
  full_name: string;
  avatar_url?: string;
  role: 'patient' | 'pharmacy_staff' | 'admin';
  is_active: boolean;
  preferences: UserPreferences;
  created_at: string;
  updated_at: string;
}

export interface UserPreferences {
  notifications: boolean;
  default_radius_km: number;
}

export interface Pharmacy {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  address: string;
  city: string;
  state?: string;
  country: string;
  latitude: number;
  longitude: number;
  phone: string;
  email?: string;
  website?: string;
  operating_hours: OperatingHours;
  logo_url?: string;
  status: 'pending' | 'approved' | 'suspended' | 'rejected';
  rejection_reason?: string;
  approved_by?: string;
  approved_at?: string;
  is_active: boolean;
  distance_km?: number;
  created_at: string;
  updated_at: string;
}

export interface OperatingHours {
  mon: DayHours;
  tue: DayHours;
  wed: DayHours;
  thu: DayHours;
  fri: DayHours;
  sat: DayHours;
  sun: DayHours;
}

export interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}

export interface MedicineCategory {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon_url?: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  medicine_count?: number;
}

export interface Medicine {
  id: string;
  name: string;
  generic_name?: string;
  brand_names: string[];
  category_id: string;
  category?: MedicineCategory;
  description?: string;
  usage_info?: string;
  side_effects?: string;
  manufacturer?: string;
  dosage_form?: string;
  strength?: string;
  requires_rx: boolean;
  image_url?: string;
  nafdac_number?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface InventoryItem {
  id: string;
  pharmacy_id: string;
  medicine_id: string;
  medicine?: Medicine;
  price: number;
  previous_price?: number;
  currency: string;
  stock_quantity: number;
  in_stock: boolean;
  low_stock_threshold: number;
  updated_by?: string;
  last_updated: string;
  created_at: string;
}

export interface PharmacyAvailability {
  pharmacy_id: string;
  pharmacy_name: string;
  address: string;
  latitude: number;
  longitude: number;
  phone: string;
  operating_hours: OperatingHours;
  logo_url?: string;
  price: number;
  currency: string;
  previous_price?: number;
  stock_quantity: number;
  in_stock: boolean;
  last_updated: string;
  distance_km: number;
  is_cheapest: boolean;
}

export interface WatchlistItem {
  id: string;
  user_id: string;
  medicine_id: string;
  pharmacy_id?: string;
  medicine?: Medicine;
  pharmacy?: Pick<Pharmacy, 'id' | 'name' | 'address' | 'phone'>;
  notify_price_change: boolean;
  notify_back_in_stock: boolean;
  target_price?: number;
  created_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  type: 'price_drop' | 'back_in_stock' | 'price_increase' | 'pharmacy_approved' | 'pharmacy_rejected' | 'system';
  title: string;
  body: string;
  data: Record<string, unknown>;
  is_read: boolean;
  read_at?: string;
  created_at: string;
}

export interface SearchHistory {
  id: string;
  user_id: string;
  query: string;
  result_count?: number;
  filters: Record<string, unknown>;
  searched_at: string;
}

// ─── API Response Types ───────────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string;
  error?: string;
  details?: ValidationError[];
  meta?: PaginationMeta;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ValidationError {
  field: string;
  message: string;
}

// ─── Request Extension ────────────────────────────────────────────────────────

declare global {
  namespace Express {
    interface Request {
      user?: import('@supabase/supabase-js').User;
      userId?: string;
      userRole?: string;
      validated?: {
        body?: Record<string, unknown>;
        params?: Record<string, unknown>;
        query?: Record<string, unknown>;
      };
    }
  }
}

// ─── Pagination Query ─────────────────────────────────────────────────────────

export interface PaginationQuery {
  page?: number;
  limit?: number;
  sort?: string;
  order?: 'asc' | 'desc';
}

// ─── Admin Types ──────────────────────────────────────────────────────────────

export interface AdminStats {
  users: {
    total: number;
    new_this_period: number;
    by_role: Record<string, number>;
  };
  pharmacies: {
    total: number;
    pending: number;
    approved: number;
    suspended: number;
  };
  medicines: {
    total: number;
    categories: number;
  };
  inventory: {
    total_items: number;
    in_stock_count: number;
  };
  searches: {
    total_this_period: number;
  };
  notifications: {
    sent_this_period: number;
  };
}

export interface ActivityItem {
  type: 'user_registered' | 'pharmacy_registered' | 'inventory_update' | 'medicine_added';
  actor: string;
  target: string;
  timestamp: string;
  metadata: Record<string, unknown>;
}
