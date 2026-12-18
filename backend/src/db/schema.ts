import { pgTable, serial, text, timestamp, integer, boolean, jsonb, uuid, index, uniqueIndex } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  walletAddress: text("wallet_address").notNull().unique(),
  email: text("email"),
  displayName: text("display_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const policies = pgTable("policies", {
  id: serial("id").primaryKey(),
  policyholderId: integer("policyholder_id").notNull().references(() => users.id),
  policyNumber: text("policy_number").notNull().unique(),
  status: text("status").notNull().default("active"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const claims = pgTable("claims", {
  id: serial("id").primaryKey(),
  policyId: integer("policy_id").notNull().references(() => policies.id),
  claimantId: integer("claimant_id").notNull().references(() => users.id),
  status: text("status").notNull().default("pending"),
  description: text("description"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const evidence = pgTable("evidence", {
  id: serial("id").primaryKey(),
  claimId: integer("claim_id").notNull().references(() => claims.id),
  fileName: text("file_name").notNull(),
  fileUrl: text("file_url").notNull(),
  mimeType: text("mime_type"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const dataExportRequests = pgTable(
  "data_export_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id),
    status: text("status").notNull().default("pending"),
    payload: jsonb("payload"),
    downloadToken: text("download_token").unique(),
    expiresAt: timestamp("expires_at"),
    downloadedAt: timestamp("downloaded_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index("data_export_requests_user_id_idx").on(table.userId),
    downloadTokenIdx: uniqueIndex("data_export_requests_download_token_idx").on(table.downloadToken),
  })
);
