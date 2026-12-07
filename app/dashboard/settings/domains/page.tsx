"use client";

import { useEffect, useState } from "react";
import { useTenant } from "@/hooks/use-tenant";

interface Domain {
  id: string;
  normalized_hostname: string;
  hostname_type: string;
  ownership_status: string;
  connection_status: string;
  dns_status: string;
  ssl_status: string;
  is_primary: boolean;
}

export default function DomainsPage() {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id ?? "";
  const [domains, setDomains] = useState<Domain[]>([]);
  const [hostname, setHostname] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!tenantId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/tenants/${tenantId}/domains`);
      const data = await res.json();
      setDomains(data.domains ?? []);
    } catch {
      setError("Failed to load domains");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [tenantId]);

  async function addDomain() {
    if (!tenantId) return;
    setError(null);
    const res = await fetch(`/api/tenants/${tenantId}/domains`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hostname }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to add domain");
      return;
    }
    setChallenge(data.verificationChallenge ?? null);
    setHostname("");
    load();
  }

  async function verify(id: string) {
    if (!tenantId) return;
    await fetch(`/api/tenants/${tenantId}/domains/${id}/verify-ownership`, { method: "POST" });
    load();
  }

  async function remove(id: string) {
    if (!tenantId) return;
    if (!confirm("Remove this domain?")) return;
    await fetch(`/api/tenants/${tenantId}/domains/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-semibold">Custom Domains</h1>
      <p className="text-sm text-muted-foreground">
        Hosting provider integration is not configured yet. Domains cannot become active until provider, DNS and SSL are ready.
      </p>

      <div className="flex gap-2">
        <input
          value={hostname}
          onChange={(e) => setHostname(e.target.value)}
          placeholder="example.com or www.example.com"
          className="border rounded px-3 py-2 flex-1"
        />
        <button onClick={addDomain} className="bg-primary text-white px-4 py-2 rounded">
          Add Domain
        </button>
      </div>

      {error && <p className="text-red-600 text-sm">{error}</p>}

      {challenge && (
        <div className="border rounded p-4 bg-yellow-50">
          <p className="font-medium">TXT verification challenge (shown once)</p>
          <p className="text-sm">Create a TXT record:</p>
          <p className="text-xs font-mono">Name: _storefy-verification.&lt;your-domain&gt;</p>
          <p className="text-xs font-mono">Value: {challenge}</p>
          <button onClick={() => navigator.clipboard.writeText(challenge)} className="text-xs underline mt-2">
            Copy value
          </button>
        </div>
      )}

      {loading && <p>Loading...</p>}

      <div className="space-y-4">
        {domains.map((d) => (
          <div key={d.id} className="border rounded p-4">
            <div className="flex justify-between">
              <span className="font-medium">{d.normalized_hostname}</span>
              <button onClick={() => remove(d.id)} className="text-red-600 text-sm">Remove</button>
            </div>
            <div className="text-xs text-muted-foreground mt-2 grid grid-cols-2 gap-1">
              <span>Ownership: {d.ownership_status}</span>
              <span>Connection: {d.connection_status}</span>
              <span>DNS: {d.dns_status}</span>
              <span>SSL: {d.ssl_status}</span>
            </div>
            <button onClick={() => verify(d.id)} className="mt-2 text-sm underline">
              Verify ownership
            </button>
            <button
              onClick={async () => {
                if (!tenantId) return;
                const res = await fetch(`/api/tenants/${tenantId}/domains/${d.id}/rotate-challenge`, { method: "POST" });
                const data = await res.json();
                if (res.ok) setChallenge(data.verificationChallenge ?? null);
                else setError(data.error ?? "Failed to rotate");
              }}
              className="mt-2 ml-4 text-sm underline"
            >
              Rotate challenge
            </button>
            <button
              disabled={
                d.ownership_status !== "verified" ||
                d.connection_status !== "connected" ||
                d.dns_status !== "valid" ||
                d.ssl_status !== "ready"
              }
              onClick={async () => {
                if (!tenantId) return;
                await fetch(`/api/tenants/${tenantId}/domains/${d.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ is_primary: true }),
                });
                load();
              }}
              className="mt-2 ml-4 text-sm underline disabled:opacity-50"
            >
              Set primary
            </button>
          </div>
        ))}
        {!loading && domains.length === 0 && <p className="text-sm text-muted-foreground">No domains yet.</p>}
      </div>
    </div>
  );
}
