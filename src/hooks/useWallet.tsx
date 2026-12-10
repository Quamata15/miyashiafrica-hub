import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLive } from "@/hooks/useLive";

interface Wallet {
  id: string;
  user_id: string;
  balance: number;
  total_earned: number;
  total_withdrawn: number;
}

interface WalletTransaction {
  id: string;
  type: string;
  amount: number;
  description: string | null;
  status: string;
  payment_method: string | null;
  created_at: string;
}

export const useWallet = () => {
  const { user } = useAuth();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchWallet = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    // Get or create wallet
    let { data } = await supabase.from("wallets")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!data) {
      const { data: newWallet } = await supabase.from("wallets")
        .insert({ user_id: user.id })
        .select()
        .single();
      data = newWallet;
    }

    if (data) setWallet(data);

    // Fetch transactions
    const { data: txns } = await supabase.from("wallet_transactions")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (txns) setTransactions(txns);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet]);
  // Balance and history update by themselves when money moves (top-up confirmed, sale paid, QR payment).
  useLive("wallet_transactions", user ? `user_id=eq.${user.id}` : null, fetchWallet);

  /** Returns {ok} or the server's security code (SEC_REAUTH, SEC_NEW_NUMBER, …) so the page can react. */
  const requestWithdrawal = useCallback(async (amount: number, paymentMethod: string, phone: string): Promise<{ ok: boolean; code?: string; error?: string }> => {
    if (!user || !wallet) return { ok: false, error: "Portefeuille introuvable" };
    if (amount > wallet.balance) return { ok: false, error: "Solde insuffisant" };

    const { error: debitError } = await supabase.rpc("debit_wallet", {
      p_amount: amount,
      p_payment_method: paymentMethod,
      p_phone: phone,
    });
    if (debitError) {
      const m = debitError.message.match(/^(SEC_[A-Z_]+)\|([\s\S]*)$/);
      return m ? { ok: false, code: m[1], error: m[2].trim() } : { ok: false, error: debitError.message.replace(/^.*?ERROR:\s*/, "") };
    }
    await fetchWallet();
    return { ok: true };
  }, [user, wallet, fetchWallet]);

  return { wallet, transactions, loading, fetchWallet, requestWithdrawal };
};
