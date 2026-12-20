/**
 * 4Sving Firestore Security Rules TDD Specification (Dirty Dozen Verification)
 * Validates every adversarial case documented in security_spec.md against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Basket Create',
    path: '/users/userA/baskets/basket_1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB', name: 'Spoofed', regionCode: 'TR', budget: 1000, currency: 'TRY', items: [], status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-Tenant Profile Read',
    path: '/users/userA',
    operation: 'get',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Write to Price Pool',
    path: '/pricePool/entry_1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: false },
    payload: { ownerId: 'userA', productName: 'Sut', price: 35, isPublic: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Ghost Field Injection',
    path: '/users/userA',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { uid: 'userA', displayName: 'Ali', regionCode: 'TR', defaultBudget: 1200, customPlatforms: [], isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'ID Poisoning on Price Pool',
    path: '/pricePool/invalid$$id..hack',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', price: 10, isPublic: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Array Overflow on customPlatforms',
    path: '/users/userA',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { customPlatforms: Array.from({ length: 20 }, (_, i) => `Market${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client Timestamp Forgery',
    path: '/pricePool/entry_2',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', createdAt: '2020-01-01T00:00:00Z', price: 20, isPublic: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Negative Price Poisoning',
    path: '/pricePool/entry_3',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', price: -50, packageSize: 1, isPublic: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Owner Tampering',
    path: '/pricePool/entry_1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal State Modification on Completed Basket',
    path: '/users/userA/baskets/completed_basket',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { budget: 9999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning on Allowed Field',
    path: '/pricePool/entry_1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { price: 'free' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unauthorized Users Collection Listing',
    path: '/users',
    operation: 'list',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
