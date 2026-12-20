import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('4Sving'),
  regionCode: text('region_code').notNull().default('TR'),
  defaultBudget: doublePrecision('default_budget').notNull().default(1200),
  customPlatformsJson: text('custom_platforms_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const savedBaskets = pgTable('saved_baskets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  regionCode: text('region_code').notNull(),
  budget: doublePrecision('budget').notNull(),
  currency: text('currency').notNull().default('TRY'),
  locationLabel: text('location_label').notNull().default(''),
  itemsJson: text('items_json').notNull().default('[]'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const pricePoolEntries = pgTable('price_pool_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  contributorTag: text('contributor_tag').notNull(),
  regionCode: text('region_code').notNull(),
  currency: text('currency').notNull().default('TRY'),
  productName: text('product_name').notNull(),
  platformName: text('platform_name').notNull(),
  unit: text('unit').notNull().default('adet'),
  packageSize: doublePrecision('package_size').notNull().default(1),
  price: doublePrecision('price').notNull(),
  sourceUrl: text('source_url').notNull().default(''),
  isPublic: boolean('is_public').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  baskets: many(savedBaskets),
  priceEntries: many(pricePoolEntries),
}));

export const savedBasketsRelations = relations(savedBaskets, ({ one }) => ({
  owner: one(users, {
    fields: [savedBaskets.userId],
    references: [users.id],
  }),
}));

export const pricePoolEntriesRelations = relations(pricePoolEntries, ({ one }) => ({
  contributor: one(users, {
    fields: [pricePoolEntries.userId],
    references: [users.id],
  }),
}));
