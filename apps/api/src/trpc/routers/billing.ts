import { z } from "zod";
import { count, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { Database } from "../../db";
import { users } from "../../db/schema";
import { router, authedProcedure } from "../init";
import { FOUNDER_LIMIT, canPurchase, createCheckout, createPortal } from "../../integrations/stripe";

async function billingRow(db: Database, userId: string) {
  const [row] = await db
    .select({
      email: users.email,
      planTier: users.planTier,
      proLifetime: users.proLifetime,
      stripeCustomerId: users.stripeCustomerId,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND" });
  return row;
}

async function founderAvailable(db: Database): Promise<boolean> {
  const [{ total }] = await db.select({ total: count() }).from(users).where(eq(users.proLifetime, true));
  return total < FOUNDER_LIMIT;
}

export const billingRouter = router({
  status: authedProcedure.query(async ({ ctx }) => {
    const row = await billingRow(ctx.db, ctx.userId);
    const purchasable = canPurchase(ctx.ageBand);
    return {
      planTier: row.planTier,
      /** False until Stripe is configured, and always for minors: nothing is gated then. */
      purchasable,
      founderAvailable: purchasable && (await founderAvailable(ctx.db)),
      trialAvailable: purchasable && !row.stripeCustomerId,
      manageable: purchasable && Boolean(row.stripeCustomerId) && !row.proLifetime,
    };
  }),

  checkout: authedProcedure
    .input(z.object({ plan: z.enum(["annual", "monthly", "founder"]) }))
    .mutation(async ({ ctx, input }) => {
      if (!canPurchase(ctx.ageBand)) throw new TRPCError({ code: "FORBIDDEN", message: "Purchases are not available" });
      const row = await billingRow(ctx.db, ctx.userId);
      if (row.planTier !== "free") throw new TRPCError({ code: "CONFLICT", message: "Already on a paid plan" });
      if (input.plan === "founder" && !(await founderAvailable(ctx.db))) {
        throw new TRPCError({ code: "CONFLICT", message: "Founder places are gone" });
      }
      return {
        url: await createCheckout({
          plan: input.plan,
          userId: ctx.userId,
          email: row.email,
          customerId: row.stripeCustomerId,
        }),
      };
    }),

  portal: authedProcedure.mutation(async ({ ctx }) => {
    const row = await billingRow(ctx.db, ctx.userId);
    if (!canPurchase(ctx.ageBand) || !row.stripeCustomerId) throw new TRPCError({ code: "NOT_FOUND" });
    return { url: await createPortal(row.stripeCustomerId) };
  }),
});
