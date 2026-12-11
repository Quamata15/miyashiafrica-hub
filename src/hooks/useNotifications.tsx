import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { notificationHref } from "@/lib/notifLink";
import { shouldPush } from "@/lib/notifyPrefs";

interface Notification {
  id: string;
  title: string;
  message: string | null;
  type: string;
  is_read: boolean;
  data: any;
  created_at: string;
}

export const useNotifications = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (data) {
      setNotifications(data);
      setUnreadCount(data.filter((n) => !n.is_read).length);
    }
  }, [user]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Real-time subscription
  useEffect(() => {
    if (!user) return;
    let prefs: Record<string, boolean> = {};
    supabase.from("user_preferences").select("notify_prefs").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => { prefs = (data?.notify_prefs as Record<string, boolean>) ?? {}; });

    const channel = supabase
      .channel(`notifications-${user.id}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const newNotif = payload.new as Notification;
          setNotifications((prev) => [newNotif, ...prev]);
          setUnreadCount((prev) => prev + 1);

          // Show toast for new notification
          // Same id everywhere: several mounted hooks show a single toast.
          toast(newNotif.title, {
            id: `notif-${newNotif.id}`,
            description: newNotif.message || undefined,
            action: { label: "Voir", onClick: () => navigate(notificationHref(newNotif)) },
          });

          // Trigger browser notification if permitted
          if (typeof Notification !== "undefined" && Notification.permission === "granted" && shouldPush(newNotif.type, prefs)) {
            try {
              const sys = new window.Notification(newNotif.title, {
                body: newNotif.message || undefined,
                icon: "/pwa-icon-192.png",
                badge: "/pwa-icon-192.png",
                tag: `miyashi-${newNotif.id}`,
              });
              sys.onclick = () => { window.focus(); navigate(notificationHref(newNotif)); sys.close(); };
            } catch {
              // Not available in this context
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, navigate]);

  const markAsRead = async (notificationId: string) => {
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", notificationId);

    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
  };

  const markAllAsRead = async () => {
    if (!user) return;
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", user.id)
      .eq("is_read", false);

    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  };

  return { notifications, unreadCount, markAsRead, markAllAsRead, refetch: fetchNotifications };
};
