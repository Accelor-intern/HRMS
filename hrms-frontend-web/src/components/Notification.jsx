import React, { useEffect, useState, useCallback } from 'react';
import { Popover, Transition } from '@headlessui/react';
import { Bell } from 'lucide-react';
import api from '../services/api';
import { cn } from '@/lib/utils'; // optional – remove if not using

export default function Notification() {
  const [notifications, setNotifications] = useState([]);

  // Load notifications
  useEffect(() => {
    api.get('/notifications').then((res) => setNotifications(res.data));
  }, []);

  // Mark all as read when panel closes
  const markAllAsRead = useCallback(() => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;

    Promise.all(
      unread.map((n) => api.put(`/notifications/${n._id}/read`))
    ).then(() => {
      setNotifications((prev) =>
        prev.map((n) => (n.read ? n : { ...n, read: true }))
      );
    });
  }, [notifications]);

  // Clear all handler
  const handleClearAll = async (close) => {
    try {
      await api.delete('/notifications/clear-all');
      setNotifications([]);
      close();
    } catch (err) {
      console.error('Failed to clear notifications:', err);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <Popover className="relative">
      {({ open, close }) => (
        <>
          <Popover.Button
            className={cn(
              'relative p-2 rounded-full hover:bg-muted focus:outline-none',
              open && 'bg-muted'
            )}
            // Optional: mark as read when opening (instead of closing)
            onClick={() => open && markAllAsRead()}
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
                {unreadCount}
              </span>
            )}
          </Popover.Button>

          <Transition
            show={open}
            enter="transition ease-out duration-200"
            enterFrom="opacity-0 translate-y-[-8px]"
            enterTo="opacity-100 translate-y-0"
            leave="transition ease-in duration-150"
            leaveFrom="opacity-100 translate-y-0"
            leaveTo="opacity-0 translate-y-[-8px]"
            afterLeave={markAllAsRead}
          >
            <Popover.Panel
              static
              className={cn(
                'absolute right-0 z-50 mt-2 w-screen max-w-xs sm:max-w-sm md:max-w-md',
                'origin-top-right rounded-md bg-popover shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none'
              )}
            >
              <div className="flex flex-col">
                {/* Header */}
                <div className="border-b border-border px-4 py-2 text-sm font-semibold text-popover-foreground">
                  Notifications
                </div>

                {/* Scrollable List */}
                <div className="max-h-96 overflow-y-auto p-2">
                  {notifications.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      No notifications
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n._id}
                        className={cn(
                          'flex flex-col gap-1 rounded-md p-3 transition-colors',
                          !n.read && 'bg-muted/50'
                        )}
                      >
                        <p className="text-sm font-medium text-popover-foreground">
                          {n.message}
                        </p>
                        <time className="text-xs text-muted-foreground">
                          {new Date(n.createdAt).toLocaleString()}
                        </time>
                      </div>
                    ))
                  )}
                </div>

                {/* Clear All */}
                {notifications.length > 0 && (
                  <div className="border-t border-border p-2">
                    <button
                      type="button"
                      onClick={() => handleClearAll(close)}
                      className="w-full text-center text-sm font-medium text-destructive hover:underline focus:outline-none"
                    >
                      Clear All Notifications
                    </button>
                  </div>
                )}
              </div>
            </Popover.Panel>
          </Transition>
        </>
      )}
    </Popover>
  );
}