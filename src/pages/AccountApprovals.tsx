
import React, { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import Layout from "@/components/Layout";
import DashboardHeader from "@/components/DashboardHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Shield, CheckCircle, XCircle, ExternalLink, Building, Clock, Filter, Loader2 } from "lucide-react";
import { sendAccountApprovalEmail } from "@/services/emailService";
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import BusinessAccountsMap from "@/components/admin/BusinessAccountsMap";
import { hasRole } from "@/lib/roles";
import { useSearchParams } from "react-router-dom";
import { directoryWindow } from "@/lib/directoryPaging";
import { DirectoryPager, PAGE_SIZES } from "@/components/user-management/DirectoryContacts";
import { RowActionsMenu, TableError, TableSkeleton } from "@/components/ui/table-states";

// Define the type for the business account data
interface BusinessAccount {
  id: string;
  name: string | null;
  email: string | null;
  created_at: string;
  updated_at: string;
  role: string;
  table_preferences: any | null;
  company_name: string | null;
  website: string | null;
  phone: string | null;
  is_business: boolean | null;
  account_status: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  postal_code: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

const AccountApprovals = () => {
  const [businessAccounts, setBusinessAccounts] = useState<BusinessAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [processingAccountIds, setProcessingAccountIds] = useState<string[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const setParams = (patch: Record<string, string | null>) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => (v === null ? next.delete(k) : next.set(k, v)));
      return next;
    }, { replace: true });
  const statusFilter = ["pending", "approved", "rejected"].includes(searchParams.get("status") || "") ? (searchParams.get("status") as string) : "all";
  const setStatusFilter = (v: string) => setParams({ status: v === "all" ? null : v, page: null });
  const pageSize = PAGE_SIZES.includes(Number(searchParams.get("size"))) ? Number(searchParams.get("size")) : 25;
  const [backfillOpen, setBackfillOpen] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const { userProfile } = useAuth();

  useEffect(() => {
    if (userProfile && userProfile.role !== 'admin') {
      window.location.href = '/dashboard';
    }
  }, [userProfile]);

  const fetchBusinessAccounts = async () => {
    try {
      setIsLoading(true);
      setLoadFailed(false);
      console.log("Fetching business accounts...");
      
      const { data, error } = await supabase.rpc('get_business_accounts_for_admin');
      
      if (error) {
        console.error("Error fetching business accounts:", error);
        throw error;
      }
      
      console.log("Raw business accounts data:", data);
      console.log("Retrieved business accounts count:", data?.length || 0);
      
      setBusinessAccounts(data || []);
    } catch (error) {
      console.error("Error fetching business accounts:", error);
      setLoadFailed(true);
      toast.error("Could not load business accounts");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (hasRole(userProfile, 'admin')) {
      fetchBusinessAccounts();
    }
  }, [userProfile]);

  const approveAccount = async (userId: string) => {
    try {
      setProcessingAccountIds(prev => [...prev, userId]);
      
      console.log(`Attempting to approve account ${userId}`);
      
      // Type assertion to make TypeScript happy
      const { data, error } = await supabase.rpc('admin_update_account_status' as any, {
        user_id: userId,
        status: 'approved'
      });

      if (error) {
        console.error("Error approving account:", error);
        throw error;
      }

      console.log(`Updated account ${userId} status to approved, result:`, data);

      const user = businessAccounts.find(account => account.id === userId);
      if (user?.email) {
        console.log(`Sending approval email to ${user.email}`);
        
        const emailSent = await sendAccountApprovalEmail(
          user.email, 
          user.name || "Customer",
          user.company_name
        );
        
        if (!emailSent) {
          toast.error("Account approved but failed to send notification email");
        } else {
          console.log("Approval email sent successfully");
        }
      }

      // Auto-create a matching QuickBooks customer for approved business accounts
      try {
        const { data: qbData, error: qbError } = await supabase.functions.invoke(
          'create-quickbooks-customer',
          { body: { userId } }
        );
        if (qbError) {
          console.error('QuickBooks customer sync failed:', qbError);
          toast.error('Account approved — QuickBooks sync failed. Retry from User Management.');
        } else {
          console.log('QuickBooks customer synced:', qbData);
        }
      } catch (qbErr) {
        console.error('QuickBooks customer sync exception:', qbErr);
        toast.error('Account approved — QuickBooks sync failed. Retry from User Management.');
      }

      toast.success("Account approved successfully");
      
      await fetchBusinessAccounts();
      
    } catch (error) {
      console.error("Error approving account:", error);
      toast.error("Failed to approve account");
    } finally {
      setProcessingAccountIds(prev => prev.filter(id => id !== userId));
    }
  };

  const rejectAccount = async (userId: string) => {
    try {
      setProcessingAccountIds(prev => [...prev, userId]);
      
      console.log(`Attempting to reject account ${userId}`);
      
      // Type assertion to make TypeScript happy
      const { data, error } = await supabase.rpc('admin_update_account_status' as any, {
        user_id: userId,
        status: 'rejected'
      });

      if (error) {
        console.error("Error rejecting account:", error);
        throw error;
      }

      console.log(`Updated account ${userId} status to rejected, result:`, data);

      const user = businessAccounts.find(account => account.id === userId);
      if (user?.email) {
        console.log(`Sending rejection email to ${user.email}`);
        
        const emailResponse = await supabase.functions.invoke("send-email", {
          body: {
            to: user.email,
            templateKey: "account.application_status",
            subject: "Your business account application status",
            text: `Hello ${user.name},\n\nWe regret to inform you that your business account application for The Cycle Courier Co. has not been approved at this time. Please contact our customer service for more information.\n\nThe Cycle Courier Co. Team`,
            from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>"
          }
        });
        
        if (emailResponse.error) {
          console.error("Error sending rejection email:", emailResponse.error);
          toast.error("Account rejected but failed to send notification email");
        } else {
          console.log("Rejection email sent successfully:", emailResponse.data);
        }
      }

      toast.success("Account rejected");
      
      await fetchBusinessAccounts();
      
    } catch (error) {
      console.error("Error rejecting account:", error);
      toast.error("Failed to reject account");
    } finally {
      setProcessingAccountIds(prev => prev.filter(id => id !== userId));
    }
  };

  const runBackfill = async () => {
    setBackfillOpen(false);
    setBackfilling(true);
    try {
      const { data, error } = await supabase.functions.invoke('backfill-quickbooks-customers', { body: {} });
      if (error) throw error;
      const { total = 0, linked = 0, created = 0, skipped = 0, errors = 0 } = data || {};
      toast.success(`Backfill complete — ${linked} linked, ${created} created, ${skipped} skipped, ${errors} errors (of ${total})`);
      await fetchBusinessAccounts();
    } catch (err: any) {
      console.error('Backfill failed:', err);
      toast.error(`Backfill failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setBackfilling(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'approved':
        return <Badge variant="success">Approved</Badge>;
      case 'rejected':
        return <Badge variant="destructive">Rejected</Badge>;
      case 'suspended':
        return <Badge variant="outline" className="bg-red-100 text-red-800">Suspended</Badge>;
      default:
        return <Badge variant="warning">Pending</Badge>;
    }
  };

  const isProcessing = (userId: string) => processingAccountIds.includes(userId);
  
  const filteredAccounts = businessAccounts.filter(account => {
    if (statusFilter === "all") return true;
    if (statusFilter === "pending") return account.account_status === "pending" || !account.account_status;
    if (statusFilter === "approved") return account.account_status === "approved";
    if (statusFilter === "rejected") return account.account_status === "rejected" || account.account_status === "suspended";
    return true;
  });
  const win = directoryWindow({
    page: Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1),
    size: pageSize,
    userCount: filteredAccounts.length,
    contactCount: 0,
  });
  const pageAccounts = filteredAccounts.slice(win.userFrom, win.userTo);

  return (
    <Layout>
      <div className="container px-4 py-6 md:px-6 mx-auto">
        <DashboardHeader>
          <div className="flex items-center">
            <Shield size={28} className="mr-2" />
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Account Approvals</h2>
              <p className="text-muted-foreground">
                Manage business account applications
              </p>
            </div>
          </div>
        </DashboardHeader>
      </div>
      
      <div className="container px-4 py-6 md:px-6 space-y-6">
        <BusinessAccountsMap accounts={filteredAccounts} />
        <Card className="overflow-hidden shadow-md">
          <CardHeader className="bg-white dark:bg-background p-6 border-b">
            <CardTitle className="flex items-center gap-2 text-3xl font-bold">
              <Building size={24} />
              Business Accounts
            </CardTitle>
            <CardDescription className="text-lg text-gray-600 dark:text-gray-400">
              Review and approve business account applications
            </CardDescription>
          </CardHeader>
          
          <div className="p-6 flex justify-between items-center flex-wrap gap-4">
            <div className="flex items-center space-x-2">
              <p className="text-sm font-medium">Filter by status:</p>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Accounts</SelectItem>
                  <SelectItem value="pending">Pending Approval</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected/Suspended</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setBackfillOpen(true)}
                disabled={backfilling}
              >
                {backfilling ? (
                  <><span className="animate-spin mr-2">◌</span> Backfilling…</>
                ) : (
                  <>Backfill QuickBooks customers</>
                )}
              </Button>
              <div className="text-sm text-muted-foreground">
                {filteredAccounts.length} of {businessAccounts.length} accounts
              </div>
            </div>
          </div>
          
          <CardContent>
            {isLoading ? (
              <TableSkeleton headers={["Company", "Contact", "Address", ""]} rows={8} lines={2} />
            ) : loadFailed ? (<TableError message="Business accounts didn't load." onRetry={fetchBusinessAccounts} />) : filteredAccounts.length === 0 ? (
              <div className="text-center p-6 text-muted-foreground">
                {statusFilter === "all" 
                  ? "No business accounts found" 
                  : `No ${statusFilter} business accounts found`}
              </div>
            ) : (
              <div>
                <Table className="table-stack md:table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead className="md:w-[22%]">Address</TableHead>
                      <TableHead className="text-right md:w-[260px]"><span className="sr-only">Actions</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageAccounts.map((account) => {
                      const status = account.account_status || "pending";
                      const busy = isProcessing(account.id);
                      const recordName = account.company_name || account.name || account.email;
                      return (
                        <TableRow key={account.id}>
                          <TableCell className="break-words [overflow-wrap:anywhere]">
                            <div className="font-medium">{account.company_name || "N/A"}</div>
                            {account.website && (
                              <a
                                href={account.website.startsWith('http') ? account.website : `https://${account.website}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-muted-foreground block break-all hover:underline mt-1"
                              >
                                {account.website} <ExternalLink size={12} className="ml-1 inline" />
                              </a>
                            )}
                            <div className="text-xs text-muted-foreground mt-1">
                              Applied {new Date(account.created_at).toLocaleDateString("en-GB")}
                              {status !== "pending" && status !== "approved" && (
                                <span className="ml-2 font-medium text-destructive">· {status === "suspended" ? "Suspended" : "Rejected"}</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell data-label="Contact" className="[overflow-wrap:anywhere]">
                            <div>{account.name}</div>
                            <div className="text-xs text-muted-foreground break-all">{account.email}</div>
                            {account.phone && (
                              <div className="text-xs text-muted-foreground">{account.phone}</div>
                            )}
                          </TableCell>
                          <TableCell data-label="Address" className="[overflow-wrap:anywhere]">
                            {account.address_line_1 ? (
                              <div className="text-xs">
                                <div>{account.address_line_1}</div>
                                {account.address_line_2 && <div>{account.address_line_2}</div>}
                                <div>
                                  {account.city}{account.postal_code ? `, ${account.postal_code}` : ''}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">No address provided</span>
                            )}
                          </TableCell>
                          <TableCell data-actions className="text-right overflow-visible">
                            {status === "pending" ? (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="min-w-24"
                                  aria-label={`Approve ${recordName}`}
                                  onClick={() => approveAccount(account.id)}
                                  disabled={busy}
                                >
                                  {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-1 h-4 w-4 text-status-done" />}
                                  Approve
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="ml-1"
                                  aria-label={`Reject ${recordName}`}
                                  onClick={() => rejectAccount(account.id)}
                                  disabled={busy}
                                >
                                  <XCircle className="mr-1 h-4 w-4 text-destructive" /> Reject
                                </Button>
                              </>
                            ) : busy ? (
                              <Loader2 className="ml-auto h-4 w-4 animate-spin text-muted-foreground" aria-label="Saving" />
                            ) : (
                              <RowActionsMenu
                                recordName={recordName}
                                actions={
                                  status === "approved"
                                    ? [{ label: "Revoke approval", icon: XCircle, destructive: true, onSelect: () => rejectAccount(account.id) }]
                                    : [{ label: "Approve account", icon: CheckCircle, onSelect: () => approveAccount(account.id) }]
                                }
                              />
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                <DirectoryPager
                  win={win}
                  size={pageSize}
                  onPage={(p) => setParams({ page: p <= 1 ? null : String(p) })}
                  onSize={(s) => setParams({ size: s === 25 ? null : String(s), page: null })}
                />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={backfillOpen} onOpenChange={setBackfillOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Backfill QuickBooks customers?</AlertDialogTitle>
            <AlertDialogDescription>
              This will run through every approved business account that isn't linked to QuickBooks yet. For each one it searches QuickBooks by email — if a customer exists it's linked, otherwise a new customer is created. Safe to re-run.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runBackfill}>Run backfill</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
};

export default AccountApprovals;
