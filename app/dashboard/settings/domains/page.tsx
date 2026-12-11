"use client";

import { useEffect, useState, useCallback } from "react";
import { useTenant } from "@/hooks/use-tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Copy, RefreshCw, AlertCircle, CheckCircle, Loader2, ExternalLink, Wrench, Wifi, Link as LinkIcon } from "lucide-react";

interface Domain {
  id: string;
  normalized_hostname: string;
  hostname_type: string;
  ownership_status: string;
  connection_status: string;
  dns_status: string;
  ssl_status: string;
  is_primary: boolean;
  provider_reference: string | null;
  verified_at: string | null;
  verification_expires_at: string | null;
  provisioning_status: string;
  provisioning_claim_expires_at: string | null;
  provisioning_error: string | null;
}

interface DnsRecord {
  type: string;
  name: string;
  value: string;
  ttl?: number;
}

interface TenantPlan {
  name: string;
  features: Record<string, unknown>;
}

interface ProvisioningStatus {
  provisioningStatus: string;
  providerReference: string | null;
  error: string | null;
  claimExpiresAt: string | null;
}

export default function DomainsPage() {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id ?? "";
  const [domains, setDomains] = useState<Domain[]>([]);
  const [hostname, setHostname] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [challengeDomain, setChallengeDomain] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [provisioning, setProvisioning] = useState<string | null>(null);
  const [polling, setPolling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<TenantPlan | null>(null);
  const [showDnsRecords, setShowDnsRecords] = useState<string | null>(null);
  const [dnsRecords, setDnsRecords] = useState<DnsRecord[]>([]);
  const [dnsLoading, setDnsLoading] = useState(false);
  const [provisioningStatuses, setProvisioningStatuses] = useState<Record<string, ProvisioningStatus>>({});

  const platformUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://storefy.com";
  const storefrontUrl = activeTenant?.slug
    ? `${platformUrl.replace(/\/$/, "")}/s/${activeTenant.slug}`
    : "";

  async function loadPlan() {
    if (!tenantId) return;
    try {
      const res = await fetch(`/api/tenants/${tenantId}/plan`);
      if (res.ok) {
        const data = await res.json();
        setPlan(data.plan);
      }
    } catch {
      // Ignore plan loading errors
    }
  }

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

  const startPolling = useCallback((domainId: string) => {
    setPolling(domainId);
    const interval = setInterval(async () => {
      if (!tenantId) {
        clearInterval(interval);
        setPolling(null);
        return;
      }
      try {
        const res = await fetch(`/api/tenants/${tenantId}/domains/${domainId}/provisioning-status`);
        if (res.ok) {
          const status = await res.json();
          setProvisioningStatuses(prev => ({ ...prev, [domainId]: status }));
          if (["provisioned", "retryable_failure", "unknown_outcome", "reconciliation_required"].includes(status.provisioningStatus)) {
            clearInterval(interval);
            setPolling(null);
            load();
          }
        } else {
          clearInterval(interval);
          setPolling(null);
        }
      } catch {
        clearInterval(interval);
        setPolling(null);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [tenantId]);

  useEffect(() => {
    let mounted = true;
    async function initialize() {
      await load();
      if (mounted) await loadPlan();
    }
    initialize();
    return () => { mounted = false; };
  }, [tenantId]);

  const canUseCustomDomain = plan?.features?.custom_domain === true;

  async function addDomain() {
    if (!tenantId || !hostname.trim()) return;
    if (!canUseCustomDomain) {
      setError("Custom domains require GROWTH or BUSINESS plan");
      return;
    }
    setError(null);
    setAdding(true);
    try {
      const res = await fetch(`/api/tenants/${tenantId}/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hostname: hostname.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to add domain");
        return;
      }
      setChallenge(data.verificationChallenge ?? null);
      setChallengeDomain(data.domain?.normalized_hostname ?? hostname.trim());
      setHostname("");
      load();
    } catch {
      setError("Failed to add domain");
    } finally {
      setAdding(false);
    }
  }

  async function verify(id: string) {
    if (!tenantId) return;
    setVerifying(id);
    try {
      const res = await fetch(`/api/tenants/${tenantId}/domains/${id}/verify-ownership`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to verify domain");
      } else if (data.status === "verified" && data.provisioning) {
        startPolling(id);
      }
      load();
    } catch {
      setError("Failed to verify domain");
    } finally {
      setVerifying(null);
    }
  }

  async function provision(id: string) {
    if (!tenantId) return;
    setProvisioning(id);
    try {
      const res = await fetch(`/api/tenants/${tenantId}/domains/${id}/provision`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to start provisioning");
      } else if (data.status === "in_progress") {
        startPolling(id);
      }
      load();
    } catch {
      setError("Failed to start provisioning");
    } finally {
      setProvisioning(null);
    }
  }

  async function retryProvisioning(id: string) {
    if (!tenantId) return;
    setProvisioning(id);
    try {
      const res = await fetch(`/api/tenants/${tenantId}/domains/${id}/provision`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to retry provisioning");
      } else if (data.status === "in_progress") {
        startPolling(id);
      }
      load();
    } catch {
      setError("Failed to retry provisioning");
    } finally {
      setProvisioning(null);
    }
  }

  async function reconcile(id: string) {
    if (!tenantId) return;
    setProvisioning(id);
    try {
      const res = await fetch(`/api/tenants/${tenantId}/domains/${id}/reconcile`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to reconcile");
      }
      load();
    } catch {
      setError("Failed to reconcile");
    } finally {
      setProvisioning(null);
    }
  }

  async function refresh(id: string) {
    if (!tenantId) return;
    setRefreshing(id);
    try {
      await fetch(`/api/tenants/${tenantId}/domains/${id}/refresh-status`, { method: "POST" });
      load();
    } catch {
      setError("Failed to refresh status");
    } finally {
      setRefreshing(null);
    }
  }

  async function remove(id: string) {
    if (!tenantId) return;
    if (!confirm("Remove this domain? This action cannot be undone.")) return;
    try {
      await fetch(`/api/tenants/${tenantId}/domains/${id}`, { method: "DELETE" });
      load();
    } catch {
      setError("Failed to remove domain");
    }
  }

  async function rotateChallenge(id: string) {
    if (!tenantId) return;
    try {
      const res = await fetch(`/api/tenants/${tenantId}/domains/${id}/rotate-challenge`, { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setChallenge(data.verificationChallenge ?? null);
        setChallengeDomain(data.domain?.normalized_hostname ?? "");
      } else {
        setError(data.error ?? "Failed to rotate challenge");
      }
    } catch {
      setError("Failed to rotate challenge");
    }
  }

  async function setPrimary(id: string) {
    if (!tenantId) return;
    try {
      await fetch(`/api/tenants/${tenantId}/domains/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_primary: true }),
      });
      load();
    } catch {
      setError("Failed to set primary domain");
    }
  }

  async function loadDnsRecords(id: string) {
    if (!tenantId) return;
    setDnsLoading(true);
    setShowDnsRecords(id);
    try {
      const res = await fetch(`/api/tenants/${tenantId}/domains/${id}/dns-records`);
      const data = await res.json();
      setDnsRecords(data.records ?? []);
    } catch {
      setError("Failed to load DNS records");
    } finally {
      setDnsLoading(false);
    }
  }

  function getStatusVariant(status: string): "success" | "warning" | "error" | "info" | "neutral" {
    switch (status) {
      case "verified":
      case "connected":
      case "valid":
      case "ready":
      case "provisioned":
        return "success";
      case "pending":
      case "in_progress":
        return "warning";
      case "failed":
      case "invalid":
      case "expired":
      case "removed":
      case "retryable_failure":
      case "unknown_outcome":
      case "reconciliation_required":
        return "error";
      default:
        return "neutral";
    }
  }

  function formatStatus(status: string): string {
    return status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ");
  }

  function getProvisioningStatusText(status: string): string {
    const map: Record<string, string> = {
      "not_started": "Ready",
      "in_progress": "Connecting...",
      "provisioned": "Successfully connected",
      "retryable_failure": "Retry available",
      "unknown_outcome": "Uncertain state",
      "reconciliation_required": "Reconciliation needed",
    };
    return map[status] || status;
  }

  if (!tenantId) {
    return (
      <div className="p-6 space-y-6">
        <div className="text-center py-12">
          <AlertCircle className="mx-auto h-12 w-12 text-muted-foreground" />
          <h2 className="mt-4 text-xl font-semibold">No active tenant</h2>
          <p className="text-sm text-muted-foreground">Select a tenant to manage custom domains.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Custom Domains</h1>
        <p className="text-sm text-muted-foreground">
          Connect your own domain to your Storefy storefront. Requires GROWTH or BUSINESS plan.
        </p>
      </div>

      {activeTenant?.slug && (
        <Card className="border-blue-100 bg-blue-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ExternalLink className="h-4 w-4 text-blue-600" />
              <span>Current Storefront URL</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 pb-4">
            <div className="flex flex-col sm:flex-row gap-2 items-center">
              <Input
                value={storefrontUrl}
                readOnly
                className="flex-1 py-2 px-3 rounded-border border-blue-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
                placeholder="https://your-platform.com/s/{slug}"
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigator.clipboard.writeText(storefrontUrl)}
                className="h-6 w-6 p-0"
              >
                <Copy className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => window.open(storefrontUrl, "_blank")}
                className="h-6 w-6 p-0"
              >
                <ExternalLink className="h-3 w-3" />
              </Button>
            </div>
            <p className="text-xs text-blue-600 mt-1">
              Customers can visit this URL to view your store. Your custom domain will work alongside this URL.
            </p>
          </CardContent>
        </Card>
      )}

      {!canUseCustomDomain && (
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="pt-6 pb-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600" />
              <div>
                <p className="font-medium text-amber-800">Custom domains not available on current plan</p>
                <p className="text-sm text-amber-700">
                  Upgrade to GROWTH or BUSINESS plan to connect custom domains.
                </p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <a href="/dashboard/billing">Upgrade Plan</a>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Add Custom Domain</CardTitle>
          <CardDescription>
            Enter your domain (e.g., example.com or www.example.com) to begin setup.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex gap-2">
            <Input
              value={hostname}
              onChange={(e) => setHostname(e.target.value)}
              placeholder="example.com or www.example.com"
              disabled={!canUseCustomDomain || adding}
              className="flex-1"
            />
            <Button onClick={addDomain} disabled={!canUseCustomDomain || adding} loading={adding}>
              Add Domain
            </Button>
          </div>
          {error && (
            <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {challenge && challengeDomain && (
        <Card className="border-amber-200 bg-amber-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-amber-600" />
              Verification Required
            </CardTitle>
            <CardDescription>
              Verify ownership of <strong>{challengeDomain}</strong> by adding the TXT record below to your DNS provider.
              This challenge is shown once. To view it again, click "Rotate Challenge" on the domain card.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-3 p-4 bg-white rounded-lg border">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <span className="text-muted-foreground">Record Type</span>
                <code className="font-mono">TXT</code>
                <span className="text-muted-foreground">Name</span>
                <code className="font-mono">_storefy-verification.{challengeDomain}</code>
                <span className="text-muted-foreground">Value</span>
                <code className="font-mono break-all">{challenge}</code>
                <span className="text-muted-foreground">TTL</span>
                <code className="font-mono">300 (5 minutes)</code>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigator.clipboard.writeText(challenge)}
                className="mt-2"
              >
                <Copy className="mr-2 h-4 w-4" />
                Copy Value
              </Button>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              DNS changes may take up to 48 hours to propagate. After adding the record, click "Verify Ownership" on the domain card.
            </p>
          </CardContent>
        </Card>
      )}

      {loading && (
        <div className="flex justify-center py-8">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Connected Domains</CardTitle>
          <CardDescription>
            Manage your connected domains and their verification status.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {!loading && domains.length === 0 && (
            <div className="py-12 text-center">
              <LinkIcon className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium">No domains connected</h3>
              <p className="text-sm text-muted-foreground">Add your first custom domain above.</p>
            </div>
          )}

          <div className="space-y-4">
            {domains.map((d) => {
              const provStatus = provisioningStatuses[d.id];
              const isProvisioning = d.provisioning_status === "in_progress" || polling === d.id;
              const isProvisioned = d.provisioning_status === "provisioned";
              const isRetryable = d.provisioning_status === "retryable_failure";
              const isUnknown = d.provisioning_status === "unknown_outcome";
              const isReconciliation = d.provisioning_status === "reconciliation_required";

              return (
                <div key={d.id} className="border rounded-lg p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg">
                        <ExternalLink className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{d.normalized_hostname}</span>
                          {d.is_primary && (
                            <StatusBadge variant="success" className="text-xs">
                              Primary
                            </StatusBadge>
                          )}
                          <StatusBadge
                            variant={getStatusVariant(d.hostname_type)}
                            className="text-xs capitalize"
                          >
                            {d.hostname_type === "apex" ? "Apex" : "WWW"}
                          </StatusBadge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {d.provider_reference
                            ? `Provider: ${d.provider_reference}`
                            : "Hosting provider not configured"}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => remove(d.id)}
                      className="text-red-600 hover:text-red-700"
                      disabled={isProvisioning}
                    >
                      Remove
                    </Button>
                  </div>

                  <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Ownership</p>
                      <StatusBadge variant={getStatusVariant(d.ownership_status)}>
                        {d.ownership_status === "verified" ? "Verified" : d.ownership_status === "pending" ? "Pending" : d.ownership_status === "expired" ? "Expired" : "Failed"}
                      </StatusBadge>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Connection</p>
                      <StatusBadge variant={getStatusVariant(d.connection_status)}>
                        {d.connection_status === "connected" ? "Connected" : d.connection_status === "pending" ? "Pending" : "Failed"}
                      </StatusBadge>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">DNS</p>
                      <StatusBadge variant={getStatusVariant(d.dns_status)}>
                        {d.dns_status === "valid" ? "Valid" : d.dns_status === "invalid" ? "Invalid" : "Pending"}
                      </StatusBadge>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">SSL</p>
                      <StatusBadge variant={getStatusVariant(d.ssl_status)}>
                        {d.ssl_status === "ready" ? "Ready" : d.ssl_status === "failed" ? "Failed" : "Pending"}
                      </StatusBadge>
                    </div>
                  </div>

                  {(d.ownership_status === "verified" && !isProvisioned) && (
                    <div className="mt-4 p-3 rounded-lg bg-blue-50 border border-blue-200">
                      <div className="flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                        <span className="font-medium text-blue-800">
                          Provisioning: {getProvisioningStatusText(d.provisioning_status)}
                        </span>
                      </div>
                      {provStatus?.claimExpiresAt && (
                        <p className="text-xs text-blue-600 mt-1">
                          Claim expires: {new Date(provStatus.claimExpiresAt).toLocaleTimeString()}
                        </p>
                      )}
                      {provStatus?.error && (
                        <p className="text-xs text-red-600 mt-1">
                          Error: {provStatus.error}
                        </p>
                      )}
                    </div>
                  )}

                  {isProvisioned && (
                    <div className="mt-4 p-3 rounded-lg bg-green-50 border border-green-200">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-5 w-5 text-green-600" />
                        <span className="font-medium text-green-800">
                          Domain successfully connected!
                        </span>
                      </div>
                      <p className="text-xs text-green-700 mt-1">
                        Your domain is now active with the storefront.
                      </p>
                    </div>
                  )}

                  {isRetryable && (
                    <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="h-5 w-5 text-red-600" />
                        <span className="font-medium text-red-800">
                          Domain connection failed.
                        </span>
                      </div>
                      <p className="text-sm text-red-700 mt-2">
                        An error occurred while connecting your domain. Don't worry!
                      </p>
                      <p className="text-sm text-red-700 mt-1">
                        Contact Storefy Team for assistance. Our team will help you connect your domain step by step.
                      </p>
                      <a
                        href={`https://wa.me/8801615158383?text=${encodeURIComponent("I'm having trouble connecting a custom domain to my Storefy store. Please help me.")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex items-center gap-2 text-green-700 hover:underline"
                      >
                        <Wrench className="h-4 w-4" />
                        Get help on WhatsApp
                      </a>
                      <div className="mt-3 flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => retryProvisioning(d.id)}
                          disabled={provisioning === d.id}
                          loading={provisioning === d.id}
                        >
                          Try Again
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => reconcile(d.id)}
                          disabled={provisioning === d.id}
                          loading={provisioning === d.id}
                        >
                          Reconcile
                        </Button>
                      </div>
                    </div>
                  )}

                  {(isUnknown || isReconciliation) && (
                    <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200">
                      <div className="flex items-center gap-2">
                        <Wifi className="h-5 w-5 text-amber-600" />
                        <span className="font-medium text-amber-800">
                          Checking your domain connection status.
                        </span>
                      </div>
                      <p className="text-sm text-amber-700 mt-2">
                        Please wait. Contact Storefy Team if needed.
                      </p>
                      <div className="mt-3 flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => reconcile(d.id)}
                          disabled={provisioning === d.id}
                          loading={provisioning === d.id}
                        >
                          Reconcile
                        </Button>
                        <a
                          href={`https://wa.me/8801615158383?text=${encodeURIComponent("I'm having trouble connecting a custom domain to my Storefy store. Please help me.")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 text-green-700 hover:underline"
                        >
                          <Wrench className="h-4 w-4" />
                          Get help on WhatsApp
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    {d.ownership_status !== "verified" && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => verify(d.id)}
                          disabled={verifying === d.id}
                          loading={verifying === d.id}
                        >
                          <CheckCircle className="mr-2 h-4 w-4" />
                          Verify Ownership
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => rotateChallenge(d.id)}
                        >
                          Rotate Challenge
                        </Button>
                      </>
                    )}

                    {d.ownership_status === "verified" && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => loadDnsRecords(d.id)}
                          disabled={dnsLoading}
                          loading={dnsLoading}
                        >
                          <RefreshCw className="mr-2 h-4 w-4" />
                          DNS Records
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => refresh(d.id)}
                          disabled={refreshing === d.id}
                          loading={refreshing === d.id}
                        >
                          <RefreshCw className="mr-2 h-4 w-4" />
                          Refresh Status
                        </Button>
                      </>
                    )}

                    {d.ownership_status === "verified" &&
                      d.connection_status === "connected" &&
                      d.dns_status === "valid" &&
                      d.ssl_status === "ready" &&
                      !d.is_primary && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPrimary(d.id)}
                      >
                        Set as Primary
                      </Button>
                    )}

                    {isProvisioning && !isProvisioned && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled
                      >
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Connecting...
                      </Button>
                    )}

                    {isRetryable && !isProvisioning && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryProvisioning(d.id)}
                        disabled={provisioning === d.id}
                        loading={provisioning === d.id}
                      >
                        Try Again
                      </Button>
                    )}
                  </div>

                  {showDnsRecords === d.id && dnsRecords.length > 0 && (
                    <div className="mt-4 p-4 bg-muted/50 rounded-lg">
                      <h4 className="font-medium mb-2">Required DNS Records</h4>
                      <div className="space-y-2 text-sm">
                        {dnsRecords.map((record, index) => (
                          <div key={index} className="flex flex-wrap gap-2 text-xs font-mono bg-white p-2 rounded border">
                            <span className="text-muted-foreground">{record.type}</span>
                            <span>{record.name}</span>
                            <span className="flex-1 break-all">{record.value}</span>
                            {record.ttl && <span className="text-muted-foreground">TTL: {record.ttl}</span>}
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => navigator.clipboard.writeText(record.value)}
                              className="h-6 w-6 p-0"
                            >
                              <Copy className="h-3 w-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setShowDnsRecords(null)} className="mt-2">
                        Hide
                      </Button>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    );
}
