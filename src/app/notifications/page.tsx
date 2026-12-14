"use client";

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type SystemNotification,
} from '@/services/notificationService';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { NotificationList } from '@/components/notifications/NotificationList';

export default function NotificationsPage() {
  const { isAuthenticated, isInitialized } = useAuth();
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    const res = await getMyNotifications(50);
    setNotifications(res.notifications);
    setUnreadCount(res.unreadCount);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isInitialized) return;
    if (isAuthenticated) {
      loadNotifications();
    } else {
      setLoading(false);
    }
  }, [isInitialized, isAuthenticated, loadNotifications]);

  const handleMarkRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    await markNotificationRead(id);
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    await markAllNotificationsRead();
  };

  if (isInitialized && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Notifications" backHref="/" />
        <PageShell
          size="narrow"
          className="flex-1 flex flex-col items-center justify-center text-center py-20"
        >
          <div className="w-16 h-16 rounded-2xl bg-surface border border-line flex items-center justify-center text-accent mb-5">
            <Lock size={26} />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink mb-2">
            Sign in to view notifications
          </h1>
          <p className="text-sm text-muted max-w-xs mb-6 leading-relaxed">
            Contest moderation updates, waitlist promotions, and podium results are delivered to your account.
          </p>
          <Link
            href="/auth"
            className="w-full max-w-xs py-3.5 px-6 rounded-xl font-semibold text-sm bg-accent-solid hover:bg-accent-hover text-white shadow-lg transition-all text-center"
          >
            Sign In
          </Link>
        </PageShell>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg text-ink">
      <PageHeader title="Notifications" backHref="/" />
      <PageShell size="narrow" className="space-y-5">
        <div className="flex items-baseline justify-between border-b border-line pb-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-ink">
              System Inbox
            </h1>
            <p className="text-xs text-muted mt-0.5">
              Official notices from Opinion Net regarding your entries, waitlist status, and Trust standing.
            </p>
          </div>
        </div>

        <NotificationList
          notifications={notifications}
          unreadCount={unreadCount}
          loading={loading || !isInitialized}
          onMarkRead={handleMarkRead}
          onMarkAllRead={handleMarkAllRead}
        />
      </PageShell>
    </div>
  );
}
