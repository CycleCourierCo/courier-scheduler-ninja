import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import Layout from "@/components/Layout";
import { toast } from "sonner";
import { Plus, AlertCircle, Webhook as WebhookIcon, Trash2 } from "lucide-react";
import { CreateWebhookDialog } from "@/components/webhooks/CreateWebhookDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { format } from "date-fns";
import { hasRole } from "@/lib/roles";
import { TableError, TableSkeleton } from "@/components/ui/table-states";

interface WebhookConfig {
  id: string;
  name: string;
  endpoint_url: string;
  secret_prefix: string;
  is_active: boolean;
  events: string[];
  last_triggered_at: string | null;
  last_delivery_status: string | null;
  created_at: string;
}

export default function WebhookConfigPage() {
  const { userProfile } = useAuth();
  const isAdmin = hasRole(userProfile, 'admin');
  const [webhooks, setWebhooks] = useState<WebhookConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const [selectedWebhook, setSelectedWebhook] = useState<string | null>(null);

  const fetchWebhooks = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('webhook_configurations')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      setLoadFailed(true);
      toast.error("Couldn't load your webhooks. Refresh the page to try again.");
      console.error(error);
    } else {
      setWebhooks(data || []);
      setLoadFailed(false);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (isAdmin) {
      fetchWebhooks();
    }
  }, [isAdmin]);

  const handleRevoke = async () => {
    if (!selectedWebhook) return;

    const { error } = await supabase.rpc('admin_revoke_webhook', {
      p_config_id: selectedWebhook
    });

    if (error) {
      toast.error("Couldn't revoke this webhook. Try again in a moment.");
      console.error(error);
    } else {
      toast.success("Webhook revoked successfully");
      fetchWebhooks();
    }
    setRevokeDialogOpen(false);
    setSelectedWebhook(null);
  };

  if (!isAdmin) {
    return (
      <Layout>
        <div className="container mx-auto py-8">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                <p>You don't have permission to access this page.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto py-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Webhook Configuration</h1>
            <p className="text-muted-foreground mt-1">
              Manage webhook endpoints for order event notifications
            </p>
          </div>
          <Button onClick={() => setShowCreateDialog(true)}>
            <Plus className="h-4 w-4 mr-2" />
            Create Webhook
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <WebhookIcon className="h-5 w-5" />
              Active Webhooks
            </CardTitle>
            <CardDescription>
              Configure webhooks to receive real-time order event notifications
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <TableSkeleton headers={["Webhook", "Events", "Last triggered", ""]} rows={4} lines={2} />
            ) : loadFailed ? (<TableError message="Webhooks didn't load." onRetry={fetchWebhooks} />) : webhooks.length === 0 ? (
              <div className="text-center py-8">
                <WebhookIcon className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground mb-4">No webhooks configured yet</p>
                <Button onClick={() => setShowCreateDialog(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Create Your First Webhook
                </Button>
              </div>
            ) : (
              <Table className="table-stack">
                <TableHeader>
                  <TableRow>
                    <TableHead>Webhook</TableHead>
                    <TableHead>Events</TableHead>
                    <TableHead>Last triggered</TableHead>
                    <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {webhooks.map((webhook) => (
                    <TableRow key={webhook.id} className={webhook.is_active ? "" : "text-muted-foreground"}>
                      <TableCell className="max-w-sm">
                        <div className="font-medium">
                          {webhook.name}
                          {!webhook.is_active && <span className="ml-2 text-xs font-medium text-destructive">Switched off</span>}
                        </div>
                        <div className="truncate text-xs text-muted-foreground" title={webhook.endpoint_url}>{webhook.endpoint_url}</div>
                        <div className="text-xs text-muted-foreground">Secret <code className="bg-muted px-1 rounded">{webhook.secret_prefix}...</code></div>
                      </TableCell>
                      <TableCell data-label="Events">
                        <div className="flex flex-wrap gap-1">
                          {webhook.events.slice(0, 2).map((event) => (
                            <Badge key={event} variant="secondary" className="text-xs">
                              {event}
                            </Badge>
                          ))}
                          {webhook.events.length > 2 && (
                            <Badge variant="outline" className="text-xs" title={webhook.events.slice(2).join(", ")}>
                              +{webhook.events.length - 2}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell data-label="Last triggered" className="whitespace-nowrap">
                        {webhook.last_triggered_at ? (
                          <>
                            <div className="text-sm">{format(new Date(webhook.last_triggered_at), 'd MMM yyyy')}</div>
                            <div className="text-xs text-muted-foreground">
                              {format(new Date(webhook.last_triggered_at), 'HH:mm:ss')}
                            </div>
                          </>
                        ) : (
                          <span className="text-muted-foreground text-sm">Never</span>
                        )}
                      </TableCell>
                      <TableCell data-actions className="text-right">
                        {webhook.is_active && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Switch off ${webhook.name}`}
                            onClick={() => {
                              setSelectedWebhook(webhook.id);
                              setRevokeDialogOpen(true);
                            }}
                          >
                            <Trash2 className="mr-1 h-4 w-4" /> Switch off
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <CreateWebhookDialog
          open={showCreateDialog}
          onOpenChange={setShowCreateDialog}
          onSuccess={fetchWebhooks}
        />

        <AlertDialog open={revokeDialogOpen} onOpenChange={setRevokeDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Revoke Webhook</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to revoke this webhook? It will no longer receive event notifications.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleRevoke}>Revoke</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Layout>
  );
}
