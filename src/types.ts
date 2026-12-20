export type UnitType = 'kg' | 'g' | 'L' | 'ml' | 'adet' | 'paket';

export type ItemPriority = 'essential' | 'flexible';

export type OptimizationMode = 'multi_store' | 'single_store' | 'strict_budget';

export interface BasketItem {
  id: string;
  name: string;
  quantity: number;
  unit: UnitType;
  priority: ItemPriority;
}

export interface PriceOffer {
  id: string;
  productName: string;
  matchedTitle?: string;
  platformName: string;
  price: number;
  packageSize: number;
  unit: UnitType;
  currency: string;
  regionCode: string;
  source: 'general_pool' | 'community_pool' | 'live_query';
  contributorTag?: string;
  ownerId?: string;
  sourceUrl?: string;
  updatedAt: string;
}

export interface GroundedSource {
  url: string;
  title: string;
}

export interface RegionConfig {
  code: string;
  countryName: string;
  nativeCountryName: string;
  culturalEdition: string;
  culturalSubtitle: string;
  currency: string;
  currencySymbol: string;
  language: string;
  defaultCity: string;
  defaultCenter: { lat: number; lng: number };
  defaultBudget: number;
  platforms: string[];
  starterBasket: BasketItem[];
  baselinePool: Omit<PriceOffer, 'id' | 'updatedAt'>[];
}

export interface RankedOffer extends PriceOffer {
  estimatedCostForTarget: number;
  comparableUnitPrice: number;
  comparableUnitLabel: string;
}

export interface OptimizedItemAllocation {
  item: BasketItem;
  adjustedQuantity: number;
  included: boolean;
  trimmedReason?: string;
  chosenOffer: RankedOffer | null;
  allOffers: RankedOffer[];
  averageCost: number;
  itemSavings: number;
}

export interface StoreAllocationGroup {
  platformName: string;
  items: OptimizedItemAllocation[];
  subtotal: number;
}

export interface OptimizedBasketResult {
  allocations: OptimizedItemAllocation[];
  storeGroups: StoreAllocationGroup[];
  totalCost: number;
  averageMarketCost: number;
  totalSavings: number;
  budget: number;
  remainingBudget: number;
  isWithinBudget: boolean;
  trimmedCount: number;
}

export interface DiscoveredStoreBranch {
  platformName: string;
  placeId: string;
  displayName: string;
  formattedAddress: string;
  location: { lat: number; lng: number };
  subtotal: number;
  itemCount: number;
}

export interface UserProfileData {
  uid: string;
  displayName: string;
  regionCode: string;
  defaultBudget: number;
  customPlatforms: string[];
}

export interface SavedBasketRecord {
  id: string;
  ownerId: string;
  name: string;
  regionCode: string;
  budget: number;
  currency: string;
  items: BasketItem[];
  status: 'active' | 'completed';
}
