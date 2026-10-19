import React, { useState, useEffect, useCallback } from "react";
import {
  Building2,
  RefreshCw,
  ExternalLink,
  Shield,
  AlertCircle,
  Search,
} from "lucide-react";
import { DesktopSession, BankAccountRecordDTO } from "../types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import { fetchBankAccounts, PaymentPermissionDeniedError } from "../services/desktopPayments";
import { launchAdminPortal } from "../services/desktopAdminSso";

export interface BankAccountsViewProps {
  session: DesktopSession | null;
  onNavigateHome: () => void;
  onOpenAuth?: () => void;
}

export const BankAccountsView: React.FC<BankAccountsViewProps> = ({
  session,
  onNavigateHome,
  onOpenAuth,
}) => {
  const isSuper = Boolean(
    session?.user?.role === "SUPER_ADMIN" ||
    session?.user?.role === "FOUNDER" ||
    session?.user?.isSuperAdmin
  );

  const canViewPayments = Boolean(
    isSuper || session?.capabilities?.["commerce.payments.view"]
  );

  const [bankAccounts, setBankAccounts] = useState<BankAccountRecordDTO[]>([]);
  const [currencyFilter, setCurrencyFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isDenied, setIsDenied] = useState<boolean>(false);
  const [isSsoLaunching, setIsSsoLaunching] = useState<boolean>(false);

  const loadAccounts = useCallback(async () => {
    if (!session || !canViewPayments) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchBankAccounts(session, {
        includeArchived: true,
        currency: currencyFilter !== "ALL" ? currencyFilter : undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
      });
      if (res.success) {
        setBankAccounts(res.bankAccounts || []);
      }
    } catch (err: any) {
      if (err instanceof PaymentPermissionDeniedError) {
        setIsDenied(true);
      } else {
        setError(err.message || "Failed to load bank accounts.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [session, canViewPayments, currencyFilter, statusFilter]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const handleOpenWebConsole = async () => {
    if (!session) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    setIsSsoLaunching(true);
    try {
      await launchAdminPortal("payments", session);
    } catch (err: any) {
      setError(err.message || "Failed to launch web admin console.");
    } finally {
      setIsSsoLaunching(false);
    }
  };

  if (!canViewPayments || isDenied) {
    return (
      <PermissionDeniedState
        requiredCapability="commerce.payments.view"
        moduleName="Institutional Bank Rails & Accounts"
        onBack={onNavigateHome}
      />
    );
  }

  const filteredAccounts = bankAccounts.filter((acc) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      acc.bankName.toLowerCase().includes(q) ||
      acc.accountTitle.toLowerCase().includes(q) ||
      (acc.nickname && acc.nickname.toLowerCase().includes(q)) ||
      acc.currency.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 flex flex-col h-full bg-surface-base overflow-hidden">
      {/* Header */}
      <header className="px-6 py-4 border-b border-border-base bg-surface-elevated flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-base font-semibold text-content-primary">
                Institutional Bank Rails
              </h1>
              <Badge variant="success" size="sm">Multi-Currency</Badge>
              <Badge variant="neutral" size="sm">Read-Only</Badge>
            </div>
            <p className="text-xs text-content-secondary mt-0.5">
              Configured treasury accounts for USD, PKR, and INR wire settlements
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={loadAccounts}
            disabled={isLoading}
            className="text-content-secondary hover:text-content-primary"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleOpenWebConsole}
            disabled={isSsoLaunching}
            className="border-border-base text-content-primary font-medium"
          >
            <ExternalLink className="w-4 h-4 mr-1.5 text-brand" />
            {isSsoLaunching ? "Connecting..." : "Manage in Web Admin"}
          </Button>
        </div>
      </header>

      {/* Security Banner */}
      <div className="px-6 py-3 border-b border-border-subtle bg-surface-elevated/40 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-2 text-xs text-content-secondary">
          <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Treasury Protection: Account numbers & IBANs are strictly masked for non-credentialed
            views. Account creation and rail toggles require SuperAdmin clearance.
          </span>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="p-4 border-b border-border-subtle bg-surface-elevated/20 flex flex-wrap items-center gap-3 shrink-0">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-content-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search bank name, title, or currency..."
            className="w-full text-xs bg-surface-base border border-border-base rounded-lg pl-8 pr-3 py-1.5 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-brand"
          />
        </div>

        <div className="flex items-center space-x-2">
          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="text-xs bg-surface-base border border-border-base rounded-lg px-2.5 py-1.5 text-content-primary"
          >
            <option value="ALL">All Currencies</option>
            <option value="PKR">PKR (Rs)</option>
            <option value="USD">USD ($)</option>
            <option value="INR">INR (₹)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs bg-surface-base border border-border-base rounded-lg px-2.5 py-1.5 text-content-primary"
          >
            <option value="ALL">All Statuses</option>
            <option value="ENABLED">Enabled</option>
            <option value="DISABLED">Disabled</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
      </div>

      {/* Content Grid */}
      <div className="flex-1 overflow-y-auto p-6">
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center space-x-2 text-red-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {isLoading ? (
          <div className="flex flex-col items-center justify-center p-12 space-y-3">
            <div className="w-6 h-6 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
            <span className="text-xs text-content-muted">Loading bank accounts...</span>
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <Building2 className="w-10 h-10 text-content-muted mb-2 opacity-50" />
            <p className="text-sm font-semibold text-content-primary">No bank accounts found</p>
            <p className="text-xs text-content-secondary mt-1">
              No accounts match the selected filters.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAccounts.map((acc) => (
              <div
                key={acc.id}
                className="p-5 rounded-2xl border border-border-base bg-surface-elevated space-y-4 shadow-sm hover:border-brand/40 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-bold text-sm text-content-primary block">
                      {acc.bankName}
                    </span>
                    {acc.nickname && (
                      <span className="text-xs text-content-secondary mt-0.5 block">
                        {acc.nickname}
                      </span>
                    )}
                  </div>
                  <Badge variant="brand" size="sm">{acc.currency}</Badge>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                      Account Title
                    </span>
                    <span className="font-medium text-content-primary">{acc.accountTitle}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                        Account Number
                      </span>
                      <span className="font-mono text-content-primary">
                        {acc.accountNumber || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                        IBAN
                      </span>
                      <span className="font-mono text-content-primary">
                        {acc.iban || "—"}
                      </span>
                    </div>
                  </div>

                  {acc.swiftCode && (
                    <div>
                      <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                        SWIFT / BIC
                      </span>
                      <span className="font-mono text-content-primary">{acc.swiftCode}</span>
                    </div>
                  )}

                  {acc.raastId && (
                    <div>
                      <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                        Raast ID
                      </span>
                      <span className="font-mono text-content-primary">{acc.raastId}</span>
                    </div>
                  )}

                  {acc.routingNumber && (
                    <div>
                      <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                        Routing / Fedwire
                      </span>
                      <span className="font-mono text-content-primary">{acc.routingNumber}</span>
                    </div>
                  )}
                </div>

                {acc.instructions && (
                  <div className="p-3 rounded-xl bg-surface-base border border-border-subtle text-[11px] text-content-secondary">
                    <span className="font-semibold text-content-primary block mb-1">
                      Student Instructions:
                    </span>
                    {acc.instructions}
                  </div>
                )}

                <div className="pt-3 border-t border-border-subtle flex items-center justify-between text-[11px] text-content-muted">
                  <div className="flex items-center space-x-1.5">
                    {acc.isDefault && <Badge variant="success" size="sm">DEFAULT</Badge>}
                    {acc.isEnabled ? (
                      <Badge variant="success" size="sm">ACTIVE</Badge>
                    ) : (
                      <Badge variant="neutral" size="sm">DISABLED</Badge>
                    )}
                  </div>
                  <span>{acc.referencedAttemptsCount || 0} orders</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
