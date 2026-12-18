'use client';

import { useEffect, useState } from 'react';
import AdminRoleGuard from '@/components/admin/AdminRoleGuard';

interface GovernanceConfig {
  quorumPercent: number;
  votingDurationHours: number;
  proposalFee: number;
  executionFee: number;
}

interface AdminUser {
  id: string;
  email: string;
  role: string;
  active: boolean;
}

const DEFAULT_CONFIG: GovernanceConfig = {
  quorumPercent: 51,
  votingDurationHours: 72,
  proposalFee: 10,
  executionFee: 5,
};

type FieldErrors = Partial<Record<keyof GovernanceConfig, string>>;

function validate(config: GovernanceConfig): FieldErrors {
  const errors: FieldErrors = {};

  if (!Number.isFinite(config.quorumPercent) || config.quorumPercent <= 0 || config.quorumPercent > 100) {
    errors.quorumPercent = 'Quorum must be between 0 and 100.';
  }
  if (!Number.isFinite(config.votingDurationHours) || config.votingDurationHours < 1 || config.votingDurationHours > 720) {
    errors.votingDurationHours = 'Voting duration must be between 1 and 720 hours.';
  }
  if (!Number.isFinite(config.proposalFee) || config.proposalFee < 0) {
    errors.proposalFee = 'Proposal fee cannot be negative.';
  }
  if (!Number.isFinite(config.executionFee) || config.executionFee < 0) {
    errors.executionFee = 'Execution fee cannot be negative.';
  }

  return errors;
}

export default function GovernanceConfigPage() {
  const [config, setConfig] = useState<GovernanceConfig>(DEFAULT_CONFIG);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersMessage, setUsersMessage] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('admin');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch('/api/admin/governance/config');
        if (!res.ok) throw new Error('Failed to load governance config');
        const data = (await res.json()) as Partial<GovernanceConfig>;
        if (!cancelled) {
          setConfig({ ...DEFAULT_CONFIG, ...data });
        }
      } catch (err) {
        if (!cancelled) {
          setMessage(err instanceof Error ? err.message : 'Failed to load governance config');
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadUsers() {
      try {
        const res = await fetch('/api/admin/users');
        if (!res.ok) throw new Error('Failed to load admin users');
        const data = (await res.json()) as AdminUser[];
        if (!cancelled) setUsers(data);
      } catch (err) {
        if (!cancelled) {
          setUsersMessage(err instanceof Error ? err.message : 'Failed to load admin users');
        }
      }
    }

    loadUsers();
    return () => {
      cancelled = true;
    };
  }, []);

  function updateField<K extends keyof GovernanceConfig>(key: K, value: string) {
    const parsed = value === '' ? NaN : Number(value);
    setConfig((prev) => ({ ...prev, [key]: parsed }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
    setStatus('idle');
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validate(config);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      setStatus('error');
      setMessage('Please fix the highlighted fields before submitting.');
      return;
    }

    setStatus('saving');
    setMessage(null);

    try {
      const res = await fetch('/api/admin/governance/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (!res.ok) throw new Error('Failed to save governance config');
      setStatus('saved');
      setMessage('Governance configuration saved.');
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : 'Failed to save governance config');
    }
  }

  async function handleCreateUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newEmail.trim()) {
      setUsersMessage('Email is required.');
      return;
    }

    setCreating(true);
    setUsersMessage(null);

    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newEmail.trim(), role: newRole }),
      });
      if (!res.ok) throw new Error('Failed to create admin user');
      const created = (await res.json()) as AdminUser;
      setUsers((prev) => [...prev, created]);
      setNewEmail('');
      setNewRole('admin');
      setUsersMessage('Admin user created.');
    } catch (err) {
      setUsersMessage(err instanceof Error ? err.message : 'Failed to create admin user');
    } finally {
      setCreating(false);
    }
  }

  async function handleDeactivateUser(id: string) {
    setUsersMessage(null);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: false }),
      });
      if (!res.ok) throw new Error('Failed to deactivate admin user');
      setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, active: false } : u)));
      setUsersMessage('Admin user deactivated.');
    } catch (err) {
      setUsersMessage(err instanceof Error ? err.message : 'Failed to deactivate admin user');
    }
  }

  async function handleRoleChange(id: string, role: string) {
    setUsersMessage(null);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) throw new Error('Failed to update admin role');
      setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, role } : u)));
      setUsersMessage('Admin role updated.');
    } catch (err) {
      setUsersMessage(err instanceof Error ? err.message : 'Failed to update admin role');
    }
  }

  return (
    <AdminRoleGuard>
      <main className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="text-2xl font-semibold">Governance Configuration</h1>
        <p className="mt-1 text-sm text-gray-500">
          Manage quorum, voting duration, and fee parameters for protocol governance.
        </p>

        <form className="mt-6 space-y-6" onSubmit={handleSubmit} noValidate>
          <fieldset className="space-y-4">
            <legend className="text-lg font-medium">Voting</legend>

            <div>
              <label htmlFor="quorumPercent" className="block text-sm font-medium">
                Quorum (%)
              </label>
              <input
                id="quorumPercent"
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={Number.isFinite(config.quorumPercent) ? config.quorumPercent : ''}
                onChange={(e) => updateField('quorumPercent', e.target.value)}
                aria-invalid={Boolean(errors.quorumPercent)}
                className="mt-1 w-full rounded border px-3 py-2"
              />
              {errors.quorumPercent && (
                <p className="mt-1 text-sm text-red-600">{errors.quorumPercent}</p>
              )}
            </div>

            <div>
              <label htmlFor="votingDurationHours" className="block text-sm font-medium">
                Voting duration (hours)
              </label>
              <input
                id="votingDurationHours"
                type="number"
                min={1}
                max={720}
                step="1"
                value={Number.isFinite(config.votingDurationHours) ? config.votingDurationHours : ''}
                onChange={(e) => updateField('votingDurationHours', e.target.value)}
                aria-invalid={Boolean(errors.votingDurationHours)}
                className="mt-1 w-full rounded border px-3 py-2"
              />
              {errors.votingDurationHours && (
                <p className="mt-1 text-sm text-red-600">{errors.votingDurationHours}</p>
              )}
            </div>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="text-lg font-medium">Fees</legend>

            <div>
              <label htmlFor="proposalFee" className="block text-sm font-medium">
                Proposal fee
              </label>
              <input
                id="proposalFee"
                type="number"
                min={0}
                step="0.01"
                value={Number.isFinite(config.proposalFee) ? config.proposalFee : ''}
                onChange={(e) => updateField('proposalFee', e.target.value)}
                aria-invalid={Boolean(errors.proposalFee)}
                className="mt-1 w-full rounded border px-3 py-2"
              />
              {errors.proposalFee && (
                <p className="mt-1 text-sm text-red-600">{errors.proposalFee}</p>
              )}
            </div>

            <div>
              <label htmlFor="executionFee" className="block text-sm font-medium">
                Execution fee
              </label>
              <input
                id="executionFee"
                type="number"
                min={0}
                step="0.01"
                value={Number.isFinite(config.executionFee) ? config.executionFee : ''}
                onChange={(e) => updateField('executionFee', e.target.value)}
                aria-invalid={Boolean(errors.executionFee)}
                className="mt-1 w-full rounded border px-3 py-2"
              />
              {errors.executionFee && (
                <p className="mt-1 text-sm text-red-600">{errors.executionFee}</p>
              )}
            </div>
          </fieldset>

          {message && (
            <p
              role="status"
              className={status === 'error' ? 'text-sm text-red-600' : 'text-sm text-green-600'}
            >
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={status === 'saving'}
            className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          >
            {status === 'saving' ? 'Saving…' : 'Save configuration'}
          </button>
        </form>

        <section className="mt-10">
          <h2 className="text-xl font-semibold">Admin Users</h2>
          <p className="mt-1 text-sm text-gray-500">
            Create, deactivate, and assign roles to admin users.
          </p>

          <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={handleCreateUser}>
            <div className="flex-1">
              <label htmlFor="newAdminEmail" className="block text-sm font-medium">
                Email
              </label>
              <input
                id="newAdminEmail"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="mt-1 w-full rounded border px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="newAdminRole" className="block text-sm font-medium">
                Role
              </label>
              <select
                id="newAdminRole"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="mt-1 rounded border px-3 py-2"
              >
                <option value="admin">Admin</option>
                <option value="superadmin">Superadmin</option>
                <option value="moderator">Moderator</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={creating}
              className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
            >
              {creating ? 'Creating…' : 'Create user'}
            </button>
          </form>

          {usersMessage && (
            <p role="status" className="mt-2 text-sm text-gray-600">
              {usersMessage}
            </p>
          )}

          <ul className="mt-4 divide-y rounded border">
            {users.length === 0 && (
              <li className="px-3 py-2 text-sm text-gray-500">No admin users found.</li>
            )}
            {users.map((user) => (
              <li key={user.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div>
                  <p className="text-sm font-medium">{user.email}</p>
                  <p className="text-xs text-gray-500">
                    {user.active ? 'Active' : 'Deactivated'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Role for ${user.email}`}
                    value={user.role}
                    disabled={!user.active}
                    onChange={(e) => handleRoleChange(user.id, e.target.value)}
                    className="rounded border px-2 py-1 text-sm"
                  >
                    <option value="admin">Admin</option>
                    <option value="superadmin">Superadmin</option>
                    <option value="moderator">Moderator</option>
                  </select>
                  <button
                    type="button"
                    disabled={!user.active}
                    onClick={() => handleDeactivateUser(user.id)}
                    className="rounded border px-2 py-1 text-sm text-red-600 disabled:opacity-50"
                  >
                    Deactivate
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </AdminRoleGuard>
  );
}
