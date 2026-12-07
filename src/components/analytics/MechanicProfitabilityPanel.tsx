import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Wrench } from 'lucide-react';
import { getMechanicProfitability } from '@/services/mechanicProfitabilityService';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { TableError, TableSkeleton } from "@/components/ui/table-states";

interface Props {
  initialFrom?: Date;
  initialTo?: Date;
}

const fmtGBP = (n: number) =>
  n.toLocaleString('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 2 });

const MechanicProfitabilityPanel: React.FC<Props> = ({ initialFrom, initialTo }) => {
  const today = new Date();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const [from, setFrom] = useState<string>(format(initialFrom || monthStart, 'yyyy-MM-dd'));
  const [to, setTo] = useState<string>(format(initialTo || today, 'yyyy-MM-dd'));

  const fromISO = new Date(`${from}T00:00:00.000Z`).toISOString();
  const toISO = new Date(`${to}T23:59:59.999Z`).toISOString();

  const { data: rows, isLoading, isError, refetch } = useQuery({
    queryKey: ['mechanic-profitability', fromISO, toISO],
    queryFn: () => getMechanicProfitability(fromISO, toISO),
  });

  const totals = (rows || []).reduce(
    (acc, r) => {
      acc.inspectionsDone += r.inspectionsDone;
      acc.inspectionRevenue += r.inspectionRevenue;
      acc.repairsDone += r.repairsDone;
      acc.repairRevenue += r.repairRevenue;
      acc.labourRevenue += r.labourRevenue;
      acc.totalRevenue += r.totalRevenue;
      acc.hoursWorked += r.hoursWorked;
      acc.wageCost += r.wageCost;
      acc.profit += r.profit;
      acc.labourProfit += r.labourProfit;
      return acc;
    },
    { inspectionsDone: 0, inspectionRevenue: 0, repairsDone: 0, repairRevenue: 0, labourRevenue: 0, totalRevenue: 0, hoursWorked: 0, wageCost: 0, profit: 0, labourProfit: 0 }
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wrench className="h-5 w-5" />
          Mechanic Profitability
        </CardTitle>
        <CardDescription>
          Revenue attributed to each mechanic (£60 per inspection released + repair value on issues they resolved),
          minus wage cost from mechanic timeslips. Labour revenue includes inspections plus the labour element of repairs.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label>From</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          </div>
          <div>
            <Label>To</Label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </div>
        </div>

        {rows && rows.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Total revenue</p>
              <p className="text-lg font-bold text-status-done">{fmtGBP(totals.totalRevenue)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Labour revenue</p>
              <p className="text-lg font-bold text-status-done">{fmtGBP(totals.labourRevenue)}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Labour profit</p>
              <p className={cn('text-lg font-bold', totals.labourProfit >= 0 ? 'text-status-done' : 'text-destructive')}>
                {fmtGBP(totals.labourProfit)}
              </p>
            </div>
          </div>
        )}

        {isLoading ? (
          <TableSkeleton headers={["Mechanic", "Inspections", "Repairs", "Labour £", "Total revenue", "Hours", "Profit", "Labour profit"]} rows={5} lines={2} />
        ) : isError ? (<TableError message="Mechanic figures didn't load." onRetry={() => refetch()} />) : rows && rows.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mechanic</TableHead>
                  <TableHead className="text-right">Inspections</TableHead>
                  <TableHead className="text-right">Repairs</TableHead>
                  <TableHead className="text-right">Labour £</TableHead>
                  <TableHead className="text-right">Total revenue</TableHead>
                  <TableHead className="text-right">Hours</TableHead>
                  <TableHead className="text-right">Profit</TableHead>
                  <TableHead className="text-right">Labour profit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.mechanicId}>
                    <TableCell className="font-medium">{r.mechanicName}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{r.inspectionsDone}<span className="block text-xs text-muted-foreground">{fmtGBP(r.inspectionRevenue)}</span></TableCell>
                    <TableCell className="text-right whitespace-nowrap">{r.repairsDone}<span className="block text-xs text-muted-foreground">{fmtGBP(r.repairRevenue)}</span></TableCell>
                    <TableCell className="text-right whitespace-nowrap">{fmtGBP(r.labourRevenue)}</TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap">{fmtGBP(r.totalRevenue)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{r.hoursWorked.toFixed(1)}<span className="block text-xs text-muted-foreground">{fmtGBP(r.wageCost)} wages</span></TableCell>
                    <TableCell className={cn('text-right font-bold whitespace-nowrap', r.profit >= 0 ? 'text-status-done' : 'text-destructive')}>
                      {fmtGBP(r.profit)}
                      <span className="block text-xs font-normal text-muted-foreground">{r.totalRevenue > 0 ? `${r.margin.toFixed(0)}% margin` : '—'}</span>
                    </TableCell>
                    <TableCell className={cn('text-right font-bold whitespace-nowrap', r.labourProfit >= 0 ? 'text-status-done' : 'text-destructive')}>{fmtGBP(r.labourProfit)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/50 font-bold">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{totals.inspectionsDone}<span className="block text-xs font-normal text-muted-foreground">{fmtGBP(totals.inspectionRevenue)}</span></TableCell>
                  <TableCell className="text-right whitespace-nowrap">{totals.repairsDone}<span className="block text-xs font-normal text-muted-foreground">{fmtGBP(totals.repairRevenue)}</span></TableCell>
                  <TableCell className="text-right whitespace-nowrap">{fmtGBP(totals.labourRevenue)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{fmtGBP(totals.totalRevenue)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{totals.hoursWorked.toFixed(1)}<span className="block text-xs font-normal text-muted-foreground">{fmtGBP(totals.wageCost)} wages</span></TableCell>
                  <TableCell className={cn('text-right font-bold whitespace-nowrap', totals.profit >= 0 ? 'text-status-done' : 'text-destructive')}>
                    {fmtGBP(totals.profit)}
                    <span className="block text-xs font-normal text-muted-foreground">{totals.totalRevenue > 0 ? `${((totals.profit / totals.totalRevenue) * 100).toFixed(0)}% margin` : '—'}</span>
                  </TableCell>
                  <TableCell className={cn('text-right font-bold whitespace-nowrap', totals.labourProfit >= 0 ? 'text-status-done' : 'text-destructive')}>{fmtGBP(totals.labourProfit)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <p className="text-xs text-muted-foreground mt-2">
              Labour revenue = inspection revenue (£60 per inspection) + the labour element of repairs priced with the parts/labour split. Labour profit = labour revenue − full mechanic wage cost.
            </p>
          </div>
        ) : (
          <p className="text-muted-foreground text-center py-6">No mechanic activity in this date range.</p>
        )}
      </CardContent>
    </Card>
  );
};

export default MechanicProfitabilityPanel;
