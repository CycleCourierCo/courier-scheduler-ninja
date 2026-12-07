import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { format, startOfMonth, subDays } from "date-fns";
import Layout from "@/components/Layout";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RefreshMask, TableEmptyRow, TableError, TableSkeleton } from "@/components/ui/table-states";
import { Skeleton } from "@/components/ui/skeleton";
import { isLowRating, NO_DRIVER, summariseRatings, type RatingRow } from "@/lib/deliveryRatings";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const when = (d: string) => format(new Date(d), "d MMM, HH:mm");
const DRIVER_HEADERS = ["Driver", "Average", "Ratings", "Low ratings"];
const RATING_HEADERS = ["Customer", "Rating", "Comment", "Driver", "Delivered"];

const RatingBadge = ({ rating }: { rating: number }) => (
  <Badge className={isLowRating(rating) ? "bg-destructive text-destructive-foreground" : "bg-success text-success-foreground"}>
    {rating} / 5
  </Badge>
);

const DeliveryRatingsPage = () => {
  const [params, setParams] = useSearchParams();
  const today = new Date();
  const fromParam = params.get("from");
  const toParam = params.get("to");
  const from = fromParam && DATE_RE.test(fromParam) ? fromParam : iso(subDays(today, 29));
  const to = toParam && DATE_RE.test(toParam) ? toParam : iso(today);
  const driver = params.get("driver") || "all";
  const show = params.get("show") === "all" ? "all" : params.get("show") === "low" ? "low" : "rated";

  const set = (patch: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
      return next;
    }, { replace: true });

  const { data: rows, isLoading, isError, isFetching, refetch, isPlaceholderData } = useQuery({
    queryKey: ["delivery-ratings", from, to],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("delivery_ratings_data" as never, { p_from: from, p_to: to } as never);
      if (error) throw error;
      return (data ?? []) as unknown as RatingRow[];
    },
    placeholderData: (prev) => prev,
  });

  const summary = useMemo(() => summariseRatings(rows ?? []), [rows]);
  const list = useMemo(() => (rows ?? []).filter((r) => {
    if (!r.sent) return false;
    if (driver !== "all" && (r.driver_name?.trim() || NO_DRIVER) !== driver) return false;
    if (show === "rated") return r.rating != null;
    if (show === "low") return isLowRating(r.rating);
    return true;
  }), [rows, driver, show]);

  const presets = [
    { label: "Last 30 days", from: iso(subDays(today, 29)), to: iso(today) },
    { label: "This month", from: iso(startOfMonth(today)), to: iso(today) },
    { label: "Last 90 days", from: iso(subDays(today, 89)), to: iso(today) },
  ];
  const stats = [
    { label: "Average rating", value: summary.average != null ? `${summary.average.toFixed(2)} / 5` : "—" },
    { label: "Ratings received", value: `${summary.rated}`, note: summary.responseRate != null ? `${summary.responseRate}% of ${summary.asked} asked` : "Nobody asked yet" },
    { label: "Low ratings (1–3)", value: `${summary.low}`, note: "Sent to the inbox" },
    { label: "5 out of 5", value: `${summary.distribution[4]}` },
  ];
  const loading = isLoading && !rows;
  const failed = isError && !rows;

  return (
    <Layout>
      <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Delivery Ratings</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Customers are asked to rate their delivery from 1 to 5 about two hours after it's completed. Low ratings go to the Customer Service Inbox.
          </p>
        </div>

        <Card>
          <CardContent className="pt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <Button key={p.label} size="sm" variant={p.from === from && p.to === to ? "default" : "outline"}
                  onClick={() => set({ from: p.from, to: p.to })}>{p.label}</Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              <div>
                <Label htmlFor="dr-from">Delivered from</Label>
                <Input id="dr-from" type="date" value={from} max={to} onChange={(e) => set({ from: e.target.value || null })} />
              </div>
              <div>
                <Label htmlFor="dr-to">To</Label>
                <Input id="dr-to" type="date" value={to} min={from} onChange={(e) => set({ to: e.target.value || null })} />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {stats.map((s) => (
            <Card key={s.label}>
              <CardContent className="pt-4">
                <p className="text-sm text-muted-foreground">{s.label}</p>
                {loading ? <Skeleton className="mt-1 h-8 w-20" /> : <p className="text-2xl font-bold">{failed ? "—" : s.value}</p>}
                <p className="min-h-4 text-xs text-muted-foreground">{!loading && !failed ? s.note : ""}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">By driver</CardTitle></CardHeader>
          <CardContent>
            {loading ? <TableSkeleton headers={DRIVER_HEADERS} rows={6} label="Loading driver ratings" />
              : failed ? <TableError message="Driver ratings didn't load." onRetry={() => refetch()} retrying={isFetching} />
              : (
                <RefreshMask active={isFetching && isPlaceholderData}>
                  <Table className="table-stack">
                    <TableHeader>
                      <TableRow>{DRIVER_HEADERS.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
                    </TableHeader>
                    <TableBody>
                      {summary.drivers.length === 0 && (
                        <TableEmptyRow colSpan={4}>No rating requests were sent for deliveries in these dates.</TableEmptyRow>
                      )}
                      {summary.drivers.map((d) => (
                        <TableRow key={d.driver} className="cursor-pointer" onClick={() => set({ driver: d.driver, show: "all" })}>
                          <TableCell data-label="Driver" className="font-medium">{d.driver}</TableCell>
                          <TableCell data-label="Average">{d.average != null ? d.average.toFixed(2) : "No ratings yet"}</TableCell>
                          <TableCell data-label="Ratings">{d.rated} <span className="text-muted-foreground">of {d.asked} asked</span></TableCell>
                          <TableCell data-label="Low ratings">
                            {d.low > 0 ? <Badge className="bg-destructive text-destructive-foreground">{d.low} low</Badge> : <span className="text-muted-foreground">None</span>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </RefreshMask>
              )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="space-y-3">
            <CardTitle className="text-base">Ratings</CardTitle>
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              <div>
                <Label htmlFor="dr-show">Show</Label>
                <Select value={show} onValueChange={(v) => set({ show: v === "rated" ? null : v })}>
                  <SelectTrigger id="dr-show"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rated">Rated</SelectItem>
                    <SelectItem value="low">Low ratings only</SelectItem>
                    <SelectItem value="all">Everyone asked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="dr-driver">Driver</Label>
                <Select value={driver} onValueChange={(v) => set({ driver: v === "all" ? null : v })}>
                  <SelectTrigger id="dr-driver"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All drivers</SelectItem>
                    {summary.drivers.map((d) => <SelectItem key={d.driver} value={d.driver}>{d.driver}</SelectItem>)}
                    {driver !== "all" && !summary.drivers.some((d) => d.driver === driver) && <SelectItem value={driver}>{driver}</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? <TableSkeleton headers={RATING_HEADERS} rows={8} lines={2} label="Loading ratings" />
              : failed ? <TableError message="Ratings didn't load." onRetry={() => refetch()} retrying={isFetching} />
              : (
                <RefreshMask active={isFetching && isPlaceholderData}>
                  <Table className="table-stack">
                    <TableHeader>
                      <TableRow>{RATING_HEADERS.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
                    </TableHeader>
                    <TableBody>
                      {list.length === 0 && (
                        <TableEmptyRow colSpan={5}>
                          {show === "low" ? "No low ratings for these dates and driver." : show === "rated" ? "No ratings yet for these dates and driver." : "Nobody was asked for these dates and driver."}
                        </TableEmptyRow>
                      )}
                      {list.slice(0, 300).map((r) => (
                        <TableRow key={r.order_id}>
                          <TableCell data-label="Customer">
                            <div className="font-medium [overflow-wrap:anywhere]">{r.customer_name || "Customer"}</div>
                            <Link to={`/orders/${r.order_id}`} className="font-mono text-xs text-muted-foreground underline [overflow-wrap:anywhere]">
                              {r.tracking_number || "Open job"}
                            </Link>
                          </TableCell>
                          <TableCell data-label="Rating">
                            {r.rating != null ? <RatingBadge rating={r.rating} /> : <span className="text-muted-foreground">No answer yet</span>}
                          </TableCell>
                          <TableCell data-label="Comment" className="max-w-md whitespace-pre-wrap [overflow-wrap:anywhere]">
                            {r.comment || <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell data-label="Driver">{r.driver_name?.trim() || <span className="text-muted-foreground">{NO_DRIVER}</span>}</TableCell>
                          <TableCell data-label="Delivered" className="whitespace-nowrap">{when(r.delivered_at)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {list.length > 300 && <p className="pt-3 text-sm text-muted-foreground">Showing the latest 300 of {list.length}. Narrow the dates to see older ones.</p>}
                </RefreshMask>
              )}
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
};

export default DeliveryRatingsPage;
