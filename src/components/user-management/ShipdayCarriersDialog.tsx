import React, { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Truck, Loader2, Link } from "lucide-react";
import { TableError, TableSkeleton } from "@/components/ui/table-states";

interface ShipdayCarrier {
  id: number;
  personalId: string;
  name: string;
  codeName: string;
  phoneNumber: string;
  email: string;
  isOnShift: boolean;
  isActive: boolean;
}

interface ShipdayCarriersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLinkCarrier?: (carrierId: number, carrierName: string, slot: 'main' | 'temp') => void;
}

const ShipdayCarriersDialog: React.FC<ShipdayCarriersDialogProps> = ({ open, onOpenChange, onLinkCarrier }) => {
  const [carriers, setCarriers] = useState<ShipdayCarrier[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [fetched, setFetched] = useState(false);

  const fetchCarriers = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('get-shipday-carriers');
      if (error) throw error;
      setCarriers(data || []);
      setFetched(true);
      setLoadFailed(false);
    } catch (error: any) {
      console.error("Error fetching carriers:", error);
      setLoadFailed(true);
      toast.error("Failed to fetch Shipday carriers");
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (open && !fetched) {
      fetchCarriers();
    }
  }, [open]);

  const handleOpenChange = (val: boolean) => {
    if (!val) setFetched(false);
    onOpenChange(val);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5" />
            Shipday Carriers
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <TableSkeleton headers={["Carrier", "Contact", ""]} rows={8} lines={2} />
        ) : loadFailed ? (<TableError message="Shipday carriers didn't load." onRetry={fetchCarriers} />) : carriers.length === 0 ? (
          <p className="text-center text-muted-foreground py-8">No carriers found.</p>
        ) : (
          <Table className="table-stack">
            <TableHeader>
              <TableRow>
                <TableHead>Carrier</TableHead>
                <TableHead>Contact</TableHead>
                {onLinkCarrier && <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {carriers.map((carrier) => (
                <TableRow key={carrier.id} className={carrier.isActive ? "" : "text-muted-foreground"}>
                  <TableCell>
                    <span className="font-medium">{carrier.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      <span className="font-mono">ID {carrier.id}</span>
                      {!carrier.isActive && <span className="font-medium text-destructive"> · Not active in Shipday</span>}
                      {carrier.isOnShift && <span className="font-medium text-status-done"> · On shift now</span>}
                    </span>
                  </TableCell>
                  <TableCell data-label="Contact">
                    {carrier.phoneNumber || "—"}
                    {carrier.email && <span className="block text-xs text-muted-foreground break-all">{carrier.email}</span>}
                  </TableCell>
                  {onLinkCarrier && (
                    <TableCell data-actions className="text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Link ${carrier.name} to a driver`}
                          onClick={() => onLinkCarrier(carrier.id, carrier.name, 'main')}
                        >
                          <Link className="h-4 w-4 mr-1" />
                          Link to Driver
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Link ${carrier.name} as a temporary driver`}
                          onClick={() => onLinkCarrier(carrier.id, carrier.name, 'temp')}
                        >
                          Link as Temp
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ShipdayCarriersDialog;
