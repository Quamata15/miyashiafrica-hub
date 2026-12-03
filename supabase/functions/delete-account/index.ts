import { createClient } from "https://esm.sh/@supabase/supabase-js@2.90.1";
import { serve } from "../_shared/http.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://miyashiafrica-hub.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Verify user with anon client
    const anonClient = createClient(supabaseUrl, (Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY"))!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await anonClient.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Use service role to delete user data and auth account
    const adminClient = createClient(supabaseUrl, serviceKey);

    // Money first: an account holding a balance, an order in progress or an open dispute cannot be
    // deleted (the user would lose funds, or the other party would be left without recourse).
    const OPEN = ["pending", "confirmed", "processing", "shipped", "in_transit", "delivered"];
    const [{ data: wallet }, { count: openOrders }, { count: openDisputes }] = await Promise.all([
      adminClient.from("wallets").select("balance").eq("user_id", user.id).maybeSingle(),
      adminClient.from("orders").select("id", { count: "exact", head: true }).or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`).in("status", OPEN),
      adminClient.from("disputes").select("id", { count: "exact", head: true }).or(`opened_by.eq.${user.id},against_user.eq.${user.id}`).not("status", "in", "(resolved,closed,rejected)"),
    ]);
    const blockers: string[] = [];
    if (Number(wallet?.balance ?? 0) > 0) blockers.push("retirez d'abord le solde de votre portefeuille");
    if ((openOrders ?? 0) > 0) blockers.push("terminez ou annulez vos commandes en cours");
    if ((openDisputes ?? 0) > 0) blockers.push("attendez la clôture de vos litiges");
    if (blockers.length) {
      return new Response(JSON.stringify({ error: `Suppression impossible pour le moment : ${blockers.join(", ")}.` }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Delete user data from public tables (cascading should handle most)
    const tables = [
      "cart_items", "favorites", "follows", "notifications", "push_subscriptions",
      "user_preferences", "user_roles", "freelance_profiles", "driver_profiles",
      "wallet_transactions", "wallets", "profiles",
    ];

    for (const table of tables) {
      await adminClient.from(table).delete().eq("user_id", user.id);
    }

    // Soft-delete products
    await adminClient.from("products").update({ is_active: false, deleted_at: new Date().toISOString() }).eq("seller_id", user.id);
    
    // Deactivate services
    await adminClient.from("services").update({ is_active: false }).eq("provider_id", user.id);

    // Delete auth user
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);
    if (deleteError) {
      return new Response(JSON.stringify({ error: "Failed to delete account" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
