import { db, getMeta, setMeta } from "./db";
import { insertRow } from "./repo";
import type { Kind } from "./types";

/**
 * Default categories, created once per account on first sign-in.
 *
 * Seeding runs *after* the first successful pull, so an existing account that
 * already has categories on the server does not get a duplicate set on a new
 * device. The guard is "does this user have any category at all", not a local
 * flag, because a local flag would be wrong on device #2.
 */

interface SeedCategory {
  name: string;
  kind: Kind;
  icon: string;
  color: string;
}

export const DEFAULT_CATEGORIES: SeedCategory[] = [
  { name: "Food", kind: "expense", icon: "food", color: "#FFB000" },
  { name: "Transport", kind: "expense", icon: "transport", color: "#56B6FF" },
  { name: "Rent", kind: "expense", icon: "home", color: "#B48CFF" },
  { name: "Bills", kind: "expense", icon: "bill", color: "#FF7AC6" },
  { name: "Shopping", kind: "expense", icon: "shopping", color: "#5BF08F" },
  { name: "Health", kind: "expense", icon: "health", color: "#FF5B5B" },
  { name: "Fun", kind: "expense", icon: "fun", color: "#FFD479" },
  { name: "Investments", kind: "expense", icon: "bank", color: "#60A5FA" },
  { name: "Other", kind: "expense", icon: "tag", color: "#8590A3" },
  { name: "Salary", kind: "income", icon: "wallet", color: "#5BF08F" },
  { name: "Freelance", kind: "income", icon: "briefcase", color: "#56B6FF" },
  { name: "Gifts", kind: "income", icon: "gift", color: "#FF7AC6" },
];

const SEED_KEY = "seed:categories:v1";

export async function seedCategoriesIfNeeded(userId: string): Promise<boolean> {
  const alreadySeeded = await getMeta<string | null>(SEED_KEY, null);
  if (alreadySeeded === userId) return false;

  const existing = await db.categories.where("user_id").equals(userId).count();
  if (existing > 0) {
    await setMeta(SEED_KEY, userId);
    return false;
  }

  for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
    const c = DEFAULT_CATEGORIES[i];
    await insertRow("categories", userId, {
      name: c.name,
      kind: c.kind,
      icon: c.icon,
      color: c.color,
      sort_order: i,
      is_archived: false,
    });
  }

  await setMeta(SEED_KEY, userId);
  return true;
}
