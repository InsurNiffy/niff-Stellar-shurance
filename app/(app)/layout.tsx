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
const IMPERSONATION_STORAGE_KEY = 'support.impersonation';
const IMPERSONATION_AUDIT_KEY = 'support.impersonation.audit';

// App-configured network. Wallet-reported passphrase is compared against this.
const APP_NETWORK_PASSPHRASE = WalletNetwork.TESTNET;

// Roles permitted to start an impersonation session for support debugging.
const SUPPORT_AGENT_ROLES = ['support_agent', 'support_admin'];

interface WalletSession {
  address: string;
  walletId: string;
  role?: string;
}

interface ImpersonationSession {
  agentAddress: string;
  policyholderAddress: string;
  startedAt: string;
}

interface ImpersonationAuditEntry {
  agentAddress: string;
  policyholderAddress: string;
  startedAt: string;
  endedAt?: string;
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
    return { address: parsed.address, walletId: parsed.walletId, role: parsed.role };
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

function isSupportAgent(role: string | undefined | null): boolean {
  return !!role && SUPPORT_AGENT_ROLES.includes(role);
}

function readImpersonation(): ImpersonationSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(IMPERSONATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ImpersonationSession>;
    if (!parsed?.agentAddress || !parsed?.policyholderAddress || !parsed?.startedAt) return null;
    return {
      agentAddress: parsed.agentAddress,
      policyholderAddress: parsed.policyholderAddress,
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

function writeImpersonation(session: ImpersonationSession | null) {
  if (typeof window === 'undefined') return;
  if (!session) {
    window.localStorage.removeItem(IMPERSONATION_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(IMPERSONATION_STORAGE_KEY, JSON.stringify(session));
}

function appendImpersonationAudit(entry: ImpersonationAuditEntry) {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(IMPERSONATION_AUDIT_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const entries = Array.isArray(parsed) ? (parsed as ImpersonationAuditEntry[]) : [];
    entries.push(entry);
    window.localStorage.setItem(IMPERSONATION_AUDIT_KEY, JSON.stringify(entries));
  } catch {
    // Audit persistence is best-effort; never block the session on failure.
  }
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
  const [role, setRole] = useState<string | null>(null);
  const [impersonation, setImpersonation] = useState<ImpersonationSession | null>(null);
  const [impersonationTarget, setImpersonationTarget] = useState('');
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
    setRole(null);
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
        setRole(session.role ?? null);
        await checkNetwork();
      } catch {
        if (cancelled) return;
        clearSession();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ensureKit, checkNetwork]);

  // Restore an active impersonation session only for authorized support agents.
  useEffect(() => {
    const session = readImpersonation();
    if (!session) return;
    if (!isSupportAgent(role) || session.agentAddress !== address) {
      writeImpersonation(null);
      return;
    }
    setImpersonation(session);
  }, [address, role]);

  const canImpersonate = isSupportAgent(role) && !!address;

  const startImpersonation = useCallback(() => {
    if (!canImpersonate || !address) return;
    const target = impersonationTarget.trim();
    if (!target) return;
    const session: ImpersonationSession = {
      agentAddress: address,
      policyholderAddress: target,
      startedAt: new Date().toISOString(),
    };
    writeImpersonation(session);
    appendImpersonationAudit({
      agentAddress: session.agentAddress,
      policyholderAddress: session.policyholderAddress,
      startedAt: session.startedAt,
    });
    setImpersonation(session);
    setImpersonationTarget('');
  }, [address, canImpersonate, impersonationTarget]);

  const exitImpersonation = useCallback(() => {
    if (!impersonation) return;
    appendImpersonationAudit({
      agentAddress: impersonation.agentAddress,
      policyholderAddress: impersonation.policyholderAddress,
      startedAt: impersonation.startedAt,
      endedAt: new Date().toISOString(),
    });
    writeImpersonation(null);
    setImpersonation(null);
  }, [impersonation]);

  // The effective address is the impersonated policyholder while a session is active.
  const effectiveAddress = impersonation?.policyholderAddress ?? address;

  const walletContextValue = useMemo<WalletContextValue>(
    () => ({
      address: effectiveAddress,
      isConnected: !!effectiveAddress,
      networkMismatch,
      connect,
      disconnect,
      signTransaction,
    }),
    [effectiveAddress, networkMismatch, connect, disconnect, signTransaction],
  );

  return (
    <WalletContext.Provider value={walletContextValue}>
      {impersonation && (
        <div
          role="status"
          aria-live="polite"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.5rem 1rem',
            background: '#fef3c7',
            color: '#92400e',
            borderBottom: '1px solid #f59e0b',
            fontSize: '0.875rem',
          }}
        >
          <span>
            Impersonating policyholder <strong>{impersonation.policyholderAddress}</strong> as{' '}
            {impersonation.agentAddress} (since {new Date(impersonation.startedAt).toLocaleString()})
          </span>
          <button type="button" onClick={exitImpersonation}>
            Exit impersonation
          </button>
        </div>
      )}
      {canImpersonate && !impersonation && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.5rem 1rem',
            borderBottom: '1px solid #e5e7eb',
            fontSize: '0.875rem',
          }}
        >
          <label htmlFor="impersonation-target">Impersonate policyholder:</label>
          <input
            id="impersonation-target"
            type="text"
            value={impersonationTarget}
            onChange={(event) => setImpersonationTarget(event.target.value)}
            placeholder="Policyholder address"
          />
          <button type="button" onClick={startImpersonation} disabled={!impersonationTarget.trim()}>
            Start impersonation
          </button>
        </div>
      )}
      {children}
    </WalletContext.Provider>
  );
}
