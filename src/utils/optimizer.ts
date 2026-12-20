import {
  BasketItem,
  OptimizationMode,
  OptimizedBasketResult,
  OptimizedItemAllocation,
  PriceOffer,
  RankedOffer,
  StoreAllocationGroup,
  UnitType,
} from '../types';

function normalizeProductKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}

function getUnitGroup(unit: UnitType): 'mass' | 'volume' | 'count' {
  if (unit === 'kg' || unit === 'g') return 'mass';
  if (unit === 'L' || unit === 'ml') return 'volume';
  return 'count';
}

function toBaseQuantity(qty: number, unit: UnitType): number {
  if (unit === 'kg') return qty * 1000;
  if (unit === 'L') return qty * 1000;
  return qty;
}

function getComparablePrice(offer: PriceOffer): { unitPrice: number; label: string } {
  const safePack = offer.packageSize > 0 ? offer.packageSize : 1;
  if (offer.unit === 'g') {
    return { unitPrice: (offer.price / safePack) * 1000, label: 'kg' };
  }
  if (offer.unit === 'kg') {
    return { unitPrice: offer.price / safePack, label: 'kg' };
  }
  if (offer.unit === 'ml') {
    return { unitPrice: (offer.price / safePack) * 1000, label: 'L' };
  }
  if (offer.unit === 'L') {
    return { unitPrice: offer.price / safePack, label: 'L' };
  }
  return { unitPrice: offer.price / safePack, label: offer.unit };
}

export function estimateCostForQuantity(offer: PriceOffer, targetQty: number, targetUnit: UnitType): number {
  const safePack = offer.packageSize > 0 ? offer.packageSize : 1;
  if (getUnitGroup(offer.unit) === getUnitGroup(targetUnit)) {
    const targetBase = toBaseQuantity(targetQty, targetUnit);
    const offerBase = toBaseQuantity(safePack, offer.unit);
    return Math.round(((targetBase / offerBase) * offer.price) * 100) / 100;
  }
  return Math.round(((targetQty / safePack) * offer.price) * 100) / 100;
}

function matchesProduct(itemName: string, offerProductName: string): boolean {
  const a = normalizeProductKey(itemName);
  const b = normalizeProductKey(offerProductName);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

export function optimizeBasket(params: {
  items: BasketItem[];
  offers: PriceOffer[];
  budget: number;
  mode: OptimizationMode;
  maxStores: number;
  activePlatforms: string[];
}): OptimizedBasketResult {
  const { items, offers, budget, mode, maxStores, activePlatforms } = params;
  const activeSet = new Set(activePlatforms.map((p) => p.toLowerCase()));

  const filteredOffers = offers.filter(
    (o) => activeSet.size === 0 || activeSet.has(o.platformName.toLowerCase())
  );

  // Build ranked offers per item
  const itemOfferLists = items.map((item) => {
    const matched = filteredOffers
      .filter((offer) => matchesProduct(item.name, offer.productName))
      .map((offer): RankedOffer => {
        const comp = getComparablePrice(offer);
        return {
          ...offer,
          estimatedCostForTarget: estimateCostForQuantity(offer, item.quantity, item.unit),
          comparableUnitPrice: Math.round(comp.unitPrice * 100) / 100,
          comparableUnitLabel: comp.label,
        };
      })
      .sort((a, b) => a.estimatedCostForTarget - b.estimatedCostForTarget);

    // Deduplicate same platform keeping cheapest (prefer live_query if tied)
    const byPlatform: Record<string, RankedOffer> = {};
    for (const offer of matched) {
      const key = offer.platformName.toLowerCase();
      const existing = byPlatform[key];
      if (
        !existing ||
        offer.estimatedCostForTarget < existing.estimatedCostForTarget ||
        (offer.estimatedCostForTarget === existing.estimatedCostForTarget && offer.source === 'live_query')
      ) {
        byPlatform[key] = offer;
      }
    }
    const deduped = Object.values(byPlatform).sort(
      (a, b) => a.estimatedCostForTarget - b.estimatedCostForTarget
    );

    return { item, ranked: deduped };
  });

  // Choose platform set depending on mode
  let allowedStores: Set<string> | null = null;

  if (mode === 'single_store') {
    const candidatePlatforms = new Set<string>();
    for (const entry of itemOfferLists) {
      for (const offer of entry.ranked) {
        candidatePlatforms.add(offer.platformName);
      }
    }
    let bestStore: string | null = null;
    let bestCoverage = -1;
    let bestCost = Number.POSITIVE_INFINITY;

    for (const platform of candidatePlatforms) {
      let coverage = 0;
      let cost = 0;
      for (const entry of itemOfferLists) {
        const match = entry.ranked.find((o) => o.platformName === platform);
        if (match) {
          coverage += 1;
          cost += match.estimatedCostForTarget;
        }
      }
      if (coverage > bestCoverage || (coverage === bestCoverage && cost < bestCost)) {
        bestCoverage = coverage;
        bestCost = cost;
        bestStore = platform;
      }
    }
    if (bestStore) {
      allowedStores = new Set([bestStore]);
    }
  } else if (maxStores > 0) {
    // Greedy top-N store selection by frequency of winning offers
    const winCounts: Record<string, number> = {};
    for (const entry of itemOfferLists) {
      if (entry.ranked[0]) {
        const store = entry.ranked[0].platformName;
        winCounts[store] = (winCounts[store] || 0) + 1;
      }
    }
    const sortedStores = Object.entries(winCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([store]) => store);

    if (sortedStores.length > maxStores) {
      allowedStores = new Set(sortedStores.slice(0, maxStores));
    }
  }

  let allocations: OptimizedItemAllocation[] = itemOfferLists.map(({ item, ranked }) => {
    const chosenOffer =
      (allowedStores
        ? ranked.find((o) => allowedStores!.has(o.platformName)) ?? ranked[0]
        : ranked[0]) ?? null;

    const averageCost =
      ranked.length > 0
        ? Math.round((ranked.reduce((sum, o) => sum + o.estimatedCostForTarget, 0) / ranked.length) * 100) / 100
        : 0;
    const chosenCost = chosenOffer ? chosenOffer.estimatedCostForTarget : 0;
    const itemSavings = Math.max(0, Math.round((averageCost - chosenCost) * 100) / 100);

    return {
      item,
      adjustedQuantity: item.quantity,
      included: true,
      chosenOffer,
      allOffers: ranked,
      averageCost,
      itemSavings,
    };
  });

  // Strict budget mode: keep essentials first, trim flexible items or scale down flexible quantities to fit strictly inside budget
  let trimmedCount = 0;
  if (mode === 'strict_budget' && budget > 0) {
    let runningTotal = allocations.reduce(
      (sum, a) => sum + (a.included && a.chosenOffer ? a.chosenOffer.estimatedCostForTarget : 0),
      0
    );

    if (runningTotal > budget) {
      // First pass: trim flexible items from most expensive to cheapest
      const flexibleIndices = allocations
        .map((a, idx) => ({ a, idx }))
        .filter(({ a }) => a.item.priority === 'flexible' && a.chosenOffer)
        .sort(
          (x, y) =>
            (y.a.chosenOffer?.estimatedCostForTarget ?? 0) -
            (x.a.chosenOffer?.estimatedCostForTarget ?? 0)
        );

      for (const { idx } of flexibleIndices) {
        if (runningTotal <= budget) break;
        const alloc = allocations[idx];
        const cost = alloc.chosenOffer?.estimatedCostForTarget ?? 0;
        // Try halving quantity if it's continuous (kg/g/L/ml) or qty > 1
        if (alloc.item.quantity > 1 || alloc.item.unit === 'kg' || alloc.item.unit === 'g' || alloc.item.unit === 'L') {
          const halfQty = Math.round((alloc.item.quantity / 2) * 100) / 100;
          const halfCost = alloc.chosenOffer
            ? estimateCostForQuantity(alloc.chosenOffer, halfQty, alloc.item.unit)
            : 0;
          if (runningTotal - (cost - halfCost) <= budget) {
            allocations[idx] = {
              ...alloc,
              adjustedQuantity: halfQty,
              trimmedReason: 'Bütçe kilidi: miktar yarıya düşürüldü',
              chosenOffer: alloc.chosenOffer
                ? { ...alloc.chosenOffer, estimatedCostForTarget: halfCost }
                : null,
            };
            runningTotal -= cost - halfCost;
            trimmedCount += 1;
            continue;
          }
        }
        allocations[idx] = {
          ...alloc,
          adjustedQuantity: 0,
          included: false,
          trimmedReason: 'Bütçe limiti nedeniyle beklemeye alındı',
        };
        runningTotal -= cost;
        trimmedCount += 1;
      }

      // Second pass if essentials alone still exceed budget: trim non-fitting expensive essentials last
      if (runningTotal > budget) {
        const essentialIndices = allocations
          .map((a, idx) => ({ a, idx }))
          .filter(({ a }) => a.included && a.chosenOffer)
          .sort(
            (x, y) =>
              (y.a.chosenOffer?.estimatedCostForTarget ?? 0) -
              (x.a.chosenOffer?.estimatedCostForTarget ?? 0)
          );

        for (const { idx } of essentialIndices) {
          if (runningTotal <= budget) break;
          const alloc = allocations[idx];
          const cost = alloc.chosenOffer?.estimatedCostForTarget ?? 0;
          allocations[idx] = {
            ...alloc,
            adjustedQuantity: 0,
            included: false,
            trimmedReason: 'Bütçe aşımı nedeniyle çıkarıldı',
          };
          runningTotal -= cost;
          trimmedCount += 1;
        }
      }
    }
  }

  // Group included items by store
  const storeMap: Record<string, StoreAllocationGroup> = {};
  let totalCost = 0;
  let averageMarketCost = 0;

  for (const alloc of allocations) {
    if (!alloc.included || !alloc.chosenOffer) continue;
    const cost = alloc.chosenOffer.estimatedCostForTarget;
    totalCost += cost;
    averageMarketCost += alloc.averageCost > 0 ? alloc.averageCost : cost;

    const store = alloc.chosenOffer.platformName;
    if (!storeMap[store]) {
      storeMap[store] = { platformName: store, items: [], subtotal: 0 };
    }
    storeMap[store].items.push(alloc);
    storeMap[store].subtotal = Math.round((storeMap[store].subtotal + cost) * 100) / 100;
  }

  totalCost = Math.round(totalCost * 100) / 100;
  averageMarketCost = Math.round(averageMarketCost * 100) / 100;
  const totalSavings = Math.max(0, Math.round((averageMarketCost - totalCost) * 100) / 100);
  const remainingBudget = Math.round((budget - totalCost) * 100) / 100;

  const storeGroups = Object.values(storeMap).sort((a, b) => b.subtotal - a.subtotal);

  return {
    allocations,
    storeGroups,
    totalCost,
    averageMarketCost,
    totalSavings,
    budget,
    remainingBudget,
    isWithinBudget: budget <= 0 || totalCost <= budget,
    trimmedCount,
  };
}
