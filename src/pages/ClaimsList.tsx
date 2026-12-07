import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Layout from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Search, ShieldAlert } from "lucide-react";
import ClaimStatusBadge from "@/components/claims/ClaimStatusBadge";
import {
  CLAIM_STATUSES,
  DAMAGE_TYPES,
  getClaimsStats,
  listClaims,
  type Claim,
  type ClaimOrder,
  type ClaimStatus,
  type ClaimsStats,
  type DerivedClaimFields,
} from "@/services/claimsService";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { CardListSkeleton, TableEmptyRow, TableError, TableErrorRow, TableSkeletonRows } from "@/components/ui/table-states";

type Row = { claim: Claim; order: ClaimOrder | null; derived: DerivedClaimFields };

const FILTER_CHIPS: { value: ClaimStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  ...CLAIM_STATUSES.map((s) => ({ value: s.value, label: s.label })),
];

const fmtMoney = (n: number | null | undefined) =>
  n == null ? "—" : `£${Number(n).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const damageLabel = (v: string | null) => DAMAGE_TYPES.find((d) => d.value === v)?.label ?? "—";

const ClaimsList = () => {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<ClaimsStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ClaimStatus | "all">("all");

  const load = async () => {
    setLoading(true);
    try {
      const [r, s] = await Promise.all([listClaims({ status: statusFilter }), getClaimsStats()]);
      setRows(r);
      setStats(s);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const filtered = (() => {
    if (!search.trim()) return rows;
    const s = search.trim().toLowerCase();
    return rows.filter(({ claim, derived }) =>
      [claim.claim_ref, derived.bookingRef, derived.customerName, derived.bikeMakeModel]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(s)),
    );
  })();

  const claimsFailed = !loading && loadFailed && rows.length === 0;
  const emptyMessage = search
    ? `No claim matches "${search}".`
    : statusFilter !== "all" ? "No claims with this status." : "No claims yet.";

  return (
    <Layout>
      <div className="container mx-auto px-4 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-7 w-7 text-primary" />
            <h1 className="text-2xl font-bold">Damage Claims</h1>
          </div>
          <Button asChild className="bg-green-600 hover:bg-green-700 text-white">
            <Link to="/claims/new">
              <Plus className="h-4 w-4 mr-2" /> New Claim
            </Link>
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card><CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Open Claims</div>
            <div className="text-2xl font-bold">{stats?.open ?? "—"}</div>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Awaiting Response</div>
            <div className="text-2xl font-bold">{stats?.awaitingInfo ?? "—"}</div>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Settled This Month</div>
            <div className="text-2xl font-bold">{fmtMoney(stats?.settledThisMonthAmount ?? 0)}</div>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Avg Days to Resolution</div>
            <div className="text-2xl font-bold">{stats?.avgDaysToResolution ?? "—"}</div>
          </CardContent></Card>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search booking ref, customer, bike…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Filter chips */}
        <div className="flex flex-wrap gap-2">
          {FILTER_CHIPS.map((f) => (
            <Button
              key={f.value}
              size="sm"
              variant={statusFilter === f.value ? "default" : "outline"}
              onClick={() => setStatusFilter(f.value)}
              className={cn(statusFilter === f.value && "bg-primary")}
            >
              {f.label}
            </Button>
          ))}
        </div>

        {/* Table */}
        <Card>
          <CardContent className="p-0">
            {/* Phones: one card per claim */}
            <ul className="divide-y md:hidden">
              {loading && <li className="px-4"><CardListSkeleton rows={6} label="Loading claims" /></li>}
              {claimsFailed && <li className="p-3"><TableError message="Claims didn't load." onRetry={load} className="min-h-24 py-5" /></li>}
              {!loading && !claimsFailed && filtered.length === 0 && (
                <li className="px-4 py-8 text-center text-sm text-muted-foreground">{emptyMessage}</li>
              )}
              {!loading && filtered.map(({ claim, derived }) => (
                <li key={claim.id}>
                  <Link to={`/claims/${claim.id}`} className="block space-y-1.5 px-4 py-3 active:bg-accent">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="break-words font-medium">{derived.customerName ?? "No customer name"}</div>
                        <div className="text-xs text-muted-foreground">{claim.claim_ref} · opened {format(new Date(claim.created_at), "d MMM yyyy")}</div>
                      </div>
                      <ClaimStatusBadge status={claim.status} />
                    </div>
                    <div className="text-sm">{derived.bikeMakeModel ?? "Bike not recorded"} · {damageLabel(claim.damage_type)}</div>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span className="break-all">{derived.bookingRef}</span>
                      <span className="shrink-0 pl-2">Settlement {fmtMoney(claim.offer_amount)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>

            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Claim</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Bike</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Settlement</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading && <TableSkeletonRows columns={5} rows={8} lines={2} />}
                  {claimsFailed && <TableErrorRow colSpan={5} message="Claims didn't load." onRetry={load} />}
                  {!loading && !claimsFailed && filtered.length === 0 && <TableEmptyRow colSpan={5}>{emptyMessage}</TableEmptyRow>}
                  {!loading && filtered.map(({ claim, derived }) => (
                    <TableRow key={claim.id} className="cursor-pointer" onClick={() => navigate(`/claims/${claim.id}`)}>
                      <TableCell>
                        <Link to={`/claims/${claim.id}`} onClick={(e) => e.stopPropagation()} className="font-mono text-sm font-medium hover:underline">
                          {claim.claim_ref}
                        </Link>
                        <div className="text-xs text-muted-foreground">Opened {format(new Date(claim.created_at), "d MMM yyyy")}</div>
                      </TableCell>
                      <TableCell>
                        <div>{derived.customerName ?? "—"}</div>
                        <div className="text-xs text-muted-foreground">{derived.bookingRef}</div>
                      </TableCell>
                      <TableCell>
                        <div>{derived.bikeMakeModel ?? "—"}</div>
                        <div className="text-xs text-muted-foreground">{damageLabel(claim.damage_type)}</div>
                      </TableCell>
                      <TableCell><ClaimStatusBadge status={claim.status} /></TableCell>
                      <TableCell className="text-right">{fmtMoney(claim.offer_amount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
};

export default ClaimsList;
