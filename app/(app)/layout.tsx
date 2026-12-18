'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard' },
  { href: '/notifications/preferences', label: 'Notification Preferences' },
];

const STORAGE_KEY = 'wallet.session';
const NOTIFICATIONS_STORAGE_KEY = 'notifications.read';
const PUSH_SUBSCRIPTION_KEY = 'push.subscription';

// App-configured network. Wallet-reported passphrase is compared against this.
const APP_NETWORK_PASSPHRASE = WalletNetwork.TESTNET;

interface WalletSession {
  address: string;
  walletId: string;
}

interface WalletContextValue {
  address: string | null;
  isConnected: boolean;
  networkMismatch: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  signTransaction: (xdr: string) => Promise<string>;
}

interface Notification {
  id: string;
  title: string;
  timestamp: string;
}

const RECENT_NOTIFICATIONS: Notification[] = [
  { id: 'n1', title: 'Your policy was created successfully', timestamp: '2024-01-15T10:30:00Z' },
  { id: 'n2', title: 'Claim submitted for review', timestamp: '2024-01-14T15:45:00Z' },
  { id: 'n3', title: 'Premium payment received', timestamp: '2024-01-13T09:00:00Z' },
];

const WalletContext = createContext<WalletContextValue | undefined>(undefined);

function readSession(): WalletSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WalletSession>;
    if (!parsed?.address || !parsed?.walletId) return null;
    return { address: parsed.address, walletId: parsed.walletId };
  } catch {
    return null;
  }
}

function clearSession() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_KEY);
}

function writeSession(session: WalletSession) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

function readReadIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function writeReadIds(ids: Set<string>) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(Array.from(ids)));
}

function initKit() {
  StellarWalletsKit.init({
    network: APP_NETWORK_PASSPHRASE,
    modules: [new FreighterModule(), new xBullModule(), new LobstrModule()],
  });
}

// Compare the wallet-reported network passphrase against the app config.
// Returns true when the wallet is on a different network than the app expects.
function detectMismatch(walletPassphrase: string | undefined | null): boolean {
  if (!walletPassphrase) return false;
  return walletPassphrase !== APP_NETWORK_PASSPHRASE;
}

// Web Push support is only relevant for mobile PWA installs.
function isMobilePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(window.navigator.userAgent);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isMobile && isStandalone;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function persistPushSubscription(subscription: PushSubscription) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PUSH_SUBSCRIPTION_KEY, JSON.stringify(subscription));
  } catch {
    // Storage may be unavailable (private mode); ignore persistence failure.
  }
}

async function registerPushSubscription(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!isMobilePwa()) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  if (typeof Notification === 'undefined') return;

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidPublicKey) return;

  try {
    const permission =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
    if (permission !== 'granted') return;

    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      }));

    persistPushSubscription(subscription);
  } catch {
    // Push setup is best-effort; never block the app on failure.
  }
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [address, setAddress] = useState<string | null>(null);
  const [extensionAvailable, setExtensionAvailable] = useState(true);
  const [networkMismatch, setNetworkMismatch] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const kitReady = useRef(false);

  const ensureKit = useCallback(() => {
    if (!kitReady.current) {
      initKit();
      kitReady.current = true;
    }
  }, []);

  const disconnect = useCallback(() => {
    clearSession();
    setAddress(null);
    setNetworkMismatch(false);
  }, []);

  // Re-check the wallet network on every wallet event.
  const checkNetwork = useCallback(async () => {
    try {
      const { networkPassphrase } = await StellarWalletsKit.getNetwork();
      setNetworkMismatch(detectMismatch(networkPassphrase));
    } catch {
      // Unable to read network: do not block on unknown state.
      setNetworkMismatch(false);
    }
  }, []);

  const connect = useCallback(async () => {
    ensureKit();
    try {
      const { address: selected } = await StellarWalletsKit.authModal();
      if (!selected) return;
      const walletId = StellarWalletsKit.selectedModule?.productId ?? 'unknown';
      writeSession({ address: selected, walletId });
      setAddress(selected);
      setExtensionAvailable(true);
      await checkNetwork();
    } catch {
      setExtensionAvailable(false);
    }
  }, [ensureKit, checkNetwork]);

  const signTransaction = useCallback(
    async (xdr: string) => {
      ensureKit();
      const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
        address,
        networkPassphrase: APP_NETWORK_PASSPHRASE,
      });
      return signedTxXdr;
    },
    [address, ensureKit],
  );

  // Silent reconnect: restore session on mount without prompting.
  useEffect(() => {
    const session = readSession();
    if (!session) return;
    ensureKit();
    let cancelled = false;
    (async () => {
      try {
        StellarWalletsKit.setWallet(session.walletId);
        const { address: current } = await StellarWalletsKit.getAddress();
        if (cancelled) return;
        if (!current || current !== session.address) {
          // Key mismatch: clear storage and require a fresh connect.
          clearSession();
          setAddress(null);
          return;
        }
        setAddress(current);
        await checkNetwork();
      } catch {
        if (cancelled) return;
        clearSession();
        setAddress(null);
        setExtensionAvailable(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ensureKit, checkNetwork]);

  // Poll the wallet network while connected so the overlay dismisses
  // automatically once the user switches to the correct network.
  useEffect(() => {
    if (!address) return;
    const interval = window.setInterval(() => {
      void checkNetwork();
    }, 3000);
    return () => window.clearInterval(interval);
  }, [address, checkNetwork]);

  // Restore persisted read state for notifications.
  useEffect(() => {
    setReadIds(readReadIds());
  }, []);

  // Register the service worker and push subscription for mobile PWA users.
  useEffect(() => {
    void registerPushSubscription();
  }, []);

  const markAsRead = useCallback((id: string) => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      writeReadIds(next);
      return next;
    });
  }, []);

  const markAllAsRead = useCallback(() => {
    setReadIds(() => {
      const next = new Set(RECENT_NOTIFICATIONS.map((n) => n.id));
      writeReadIds(next);
      return next;
    });
  }, []);

  const unreadCount = useMemo(
    () => RECENT_NOTIFICATIONS.filter((n) => !readIds.has(n.id)).length,
    [readIds],
  );

  const value = useMemo<WalletContextValue>(
    () => ({
      address,
      isConnected: Boolean(address),
      networkMismatch,
      connect,
      disconnect,
      signTransaction,
    }),
    [address, networkMismatch, connect, disconnect, signTransaction],
  );

  return (
    <WalletContext.Provider value={value}>
      <div className="min-h-screen bg-gray-50">
        <header className="border-b bg-white">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === '/'
                  ? pathname === '/'
                  : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    active
                      ? 'text-sm font-semibold text-gray-900'
                      : 'text-sm text-gray-600 hover:text-gray-900'
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </header>
        {!extensionAvailable && (
          <div
            role="status"
            className="w-full bg-amber-100 px-4 py-2 text-center text-sm text-amber-900"
          >
            Wallet extension not detected. Install Freighter, xBull, or Lobstr to connect.
          </div>
        )}
        {networkMismatch && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="network-mismatch-title"
            aria-describedby="network-mismatch-desc"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          >
            <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
              <h2
                id="network-mismatch-title"
                className="text-lg font-semibold text-gray-900"
              >
                Wrong network
              </h2>
              <p
                id="network-mismatch-desc"
                className="mt-2 text-sm text-gray-700"
              >
                Your wallet is connected to a different network than this app. Switch
                your wallet to the correct network to continue.
              </p>
              <button
                type="button"
                autoFocus
                onClick={() => void checkNetwork()}
                className="mt-4 w-full rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                Switch Network
              </button>
            </div>
          </div>
        )}
        {address && (
          <div className="relative flex justify-end px-4 pt-2">
            <button
              type="button"
              aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              aria-haspopup="true"
              aria-expanded={notificationsOpen}
              onClick={() => setNotificationsOpen((open) => !open)}
              className="relative rounded-full p-2 text-gray-600 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white">
                  {unreadCount}
                </span>
              )}
            </button>
            {notificationsOpen && (
              <div
                role="menu"
                className="absolute right-4 top-full z-40 mt-2 w-80 rounded-lg border border-gray-200 bg-white shadow-lg"
              >
                <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2">
                  <span className="text-sm font-semibold text-gray-900">Notifications</span>
                  <button
                    type="button"
                    onClick={markAllAsRead}
                    disabled={unreadCount === 0}
                    className="text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:cursor-not-allowed disabled:text-gray-400"
                  >
                    Mark all as read
                  </button>
                </div>
                <ul className="max-h-80 overflow-y-auto">
                  {RECENT_NOTIFICATIONS.map((notification) => {
                    const isRead = readIds.has(notification.id);
                    return (
                      <li key={notification.id}>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => markAsRead(notification.id)}
                          className={`flex w-full items-start gap-2 px-4 py-3 text-left hover:bg-gray-50 ${
                            isRead ? 'bg-white' : 'bg-indigo-50'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${
                              isRead ? 'bg-transparent' : 'bg-indigo-600'
                            }`}
                          />
                          <span className="flex-1">
                            <span
                              className={`block text-sm ${
                                isRead ? 'text-gray-600' : 'font-medium text-gray-900'
                              }`}
                            >
                              {notification.title}
                            </span>
                            <span className="mt-0.5 block text-xs text-gray-500">
                              {new Date(notification.timestamp).toLocaleString()}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
        <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      </div>
    </WalletContext.Provider>
  );
}
