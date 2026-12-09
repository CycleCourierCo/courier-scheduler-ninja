import React, { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import Layout from "@/components/Layout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { UserPlus, Trash2, Pencil, Search, Truck, Loader2, KeyRound } from "lucide-react";
import DriverPhotoPinDialog from "@/components/users/DriverPhotoPinDialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CardListSkeleton, RefreshMask, RowActionsMenu, TableEmptyRow, TableError, TableErrorRow, TableSkeleton, TableSkeletonRows } from "@/components/ui/table-states";
import { UserProfile, UserRole } from "@/types/user";
import { AbsenceApprovalsCard } from "@/components/user-management/AbsenceApprovalsCard";
import { EditUserDialog } from "@/components/user-management/EditUserDialog";
import ShipdayCarriersDialog from "@/components/user-management/ShipdayCarriersDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { ALL_ROLES } from "@/lib/roles";
import { daysUntil } from "@/components/user-management/DriverLicenceTab";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { directoryWindow } from "@/lib/directoryPaging";
import { countDirectoryContacts, deleteContact, fetchDirectoryContacts, updateContact, type Contact, type ContactEdit } from "@/services/contactService";
import { ContactCard, ContactRow, DirectoryPager, EditContactDialog, PAGE_SIZES, PersonCell, TodoChip } from "@/components/user-management/DirectoryContacts";
import PendingLicenceUploads, { LICENCE_BUCKET, LICENCE_SLOTS, type PendingLicenceFiles } from "@/components/user-management/PendingLicenceUploads";

const UserManagement: React.FC = () => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [rolesByUser, setRolesByUser] = useState<Record<string, UserRole[]>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [pinDriver, setPinDriver] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<{ kind: "user" | "contact"; id: string; name: string; savedBy: string | null } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterRole, setFilterRole] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const showType = (["users", "contacts"].includes(searchParams.get("show") || "") ? searchParams.get("show") : "all") as "all" | "users" | "contacts";
  const pageSize = PAGE_SIZES.includes(Number(searchParams.get("size"))) ? Number(searchParams.get("size")) : 50;
  const requestedPage = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const setParams = (patch: Record<string, string | null>) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => (v === null ? next.delete(k) : next.set(k, v)));
      return next;
    }, { replace: true });
  const goToPage = (p: number) => setParams({ page: p <= 1 ? null : String(p) });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(t);
  }, [searchTerm]);
  const [carriersDialogOpen, setCarriersDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [licenceFiles, setLicenceFiles] = useState<PendingLicenceFiles>({});
  const [newUser, setNewUser] = useState<{
    email: string;
    password: string;
    name: string;
    role: UserRole;
    phone: string;
    hourly_rate: string;
    workshop_hourly_rate: string;
    licence_number: string;
    licence_expiry: string;
  }>({
    email: "",
    password: "",
    name: "",
    role: "b2c_customer",
    phone: "",
    hourly_rate: "",
    workshop_hourly_rate: "",
    licence_number: "",
    licence_expiry: "",
  });

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const [{ data, error }, { data: rolesData, error: rolesErr }] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(1000),
        supabase.from('user_roles').select('user_id, role'),
      ]);

      if (error) throw error;
      if (rolesErr) throw rolesErr;

      const map: Record<string, UserRole[]> = {};
      (rolesData || []).forEach((row: any) => {
        if (!map[row.user_id]) map[row.user_id] = [];
        map[row.user_id].push(row.role as UserRole);
      });
      setRolesByUser(map);
      setUsers((data || []) as UserProfile[]);
    } catch (error) {
      console.error("Error fetching users:", error);
      setLoadError(true);
      if (users.length > 0) toast.error("Couldn't refresh users. Showing the last list that loaded.");
    } finally {
      setLoading(false);
    }
  };

  const getUserRoles = (u: UserProfile): UserRole[] => {
    const fromMap = rolesByUser[u.id];
    if (fromMap && fromMap.length) return fromMap;
    return u.role ? [u.role] : [];
  };

  const handleRolesChange = async (userId: string, nextRoles: UserRole[]) => {
    if (nextRoles.length === 0) {
      toast.error("Every user needs at least one role — pick one before saving.");
      return;
    }
    try {
      const previousRoles = getUserRoles(users.find(u => u.id === userId) || ({ id: userId } as UserProfile));
      const { error } = await supabase.functions.invoke('manage-user-roles', {
        body: { action: 'setMany', userId, roles: nextRoles }
      });
      if (error) throw error;
      setRolesByUser(prev => ({ ...prev, [userId]: nextRoles }));

      // Driver role newly added to a user with no Shipday carrier yet — create one.
      const target = users.find(u => u.id === userId);
      const becameDriver = nextRoles.includes('driver') && !previousRoles.includes('driver');
      if (becameDriver && target && !target.shipday_driver_id) {
        const shipdayOk = await createShipdayForUser(target);
        if (shipdayOk) {
          toast.success("Roles updated — Shipday driver created.");
        } else {
          toast.warning("Roles updated, but the Shipday driver couldn't be created. Link one from the driver's record, or ask an admin to retry.");
        }
      } else {
        toast.success("Roles updated");
      }
      fetchUsers();
    } catch (error) {
      console.error("Error updating roles:", error);
      toast.error("Couldn't update this user's roles. Try again in a moment.");
    }
  };

  /** Creates the main + Temp Shipday carriers for an existing user and saves the IDs. Returns true on success. */
  const createShipdayForUser = async (user: UserProfile): Promise<boolean> => {
    try {
      const { data, error } = await supabase.functions.invoke('create-shipday-carrier', {
        body: { name: user.name || user.email || 'Driver', email: user.email, phone: user.phone || '' }
      });
      if (error) throw error;
      if (!data?.main?.id) return false;
      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          shipday_driver_id: String(data.main.id),
          shipday_driver_name: data.main.name,
          shipday_temp_driver_id: data.temp?.id ? String(data.temp.id) : null,
          shipday_temp_driver_name: data.temp?.name ?? null,
        } as any)
        .eq('id', user.id);
      if (updateError) throw updateError;
      return true;
    } catch (error) {
      console.error("Error creating Shipday carrier for user:", error);
      return false;
    }
  };

  const resetNewUser = () => {
    setNewUser({
      email: "",
      password: "",
      name: "",
      role: "b2c_customer",
      phone: "",
      hourly_rate: "",
      workshop_hourly_rate: "",
      licence_number: "",
      licence_expiry: "",
    });
    setLicenceFiles({});
  };

  /** Uploads any chosen licence documents for a freshly created driver. */
  const uploadLicenceFiles = async (userId: string): Promise<Record<string, string>> => {
    const paths: Record<string, string> = {};
    for (const slot of LICENCE_SLOTS) {
      const file = licenceFiles[slot.key];
      if (!file) continue;
      const ext = file.name.split(".").pop()?.toLowerCase() || (file.type === "application/pdf" ? "pdf" : "jpg");
      const path = `${userId}/${slot.fileBase}.${ext}`;
      const { error } = await supabase.storage.from(LICENCE_BUCKET).upload(path, file, {
        upsert: true,
        contentType: file.type,
        cacheControl: "3600",
      });
      if (error) {
        console.error("Licence upload failed:", error);
        toast.error(`Couldn't upload the ${slot.label.toLowerCase()} — add it from the user's Licence tab.`);
        continue;
      }
      paths[slot.key] = path;
    }
    return paths;
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!newUser.email || !newUser.password || !newUser.name) {
      toast.error("Fill in the name, email and role before creating this user.");
      return;
    }

    setCreating(true);
    try {
      // Everything happens server-side so the admin's own session is never disturbed.
      const { data, error } = await supabase.functions.invoke('create-driver-user', {
        body: {
          name: newUser.name,
          email: newUser.email,
          password: newUser.password,
          role: newUser.role,
          phone: newUser.phone,
          hourly_rate: newUser.hourly_rate,
          workshop_hourly_rate: newUser.workshop_hourly_rate,
          licence_number: newUser.licence_number,
          licence_expiry: newUser.licence_expiry,
        },
      });

      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);

      const userId = (data as any)?.userId as string | undefined;
      const warnings = ((data as any)?.warnings as string[] | undefined) || [];
      const shipday = (data as any)?.shipday;

      if (userId && newUser.role === 'driver') {
        const licencePaths = await uploadLicenceFiles(userId);
        if (Object.keys(licencePaths).length > 0) {
          const { error: attachError } = await supabase.functions.invoke('create-driver-user', {
            body: { action: 'attachLicence', userId, paths: licencePaths },
          });
          if (attachError) {
            console.error("Saving licence document locations failed:", attachError);
            toast.error("The licence files uploaded, but weren't linked to the driver. Re-upload them from their Licence tab.");
          }
        }

        if (shipday?.main?.id && shipday?.temp?.id) {
          toast.success(`Created "${shipday.main.name}" and "${shipday.temp.name}" in Shipday`);
        }
      }

      if (warnings.length > 0) {
        toast.warning(`User created, but: ${warnings.join('; ')}`);
      } else {
        toast.success("User created successfully");
      }

      resetNewUser();
      fetchUsers();
    } catch (error: any) {
      console.error("Error creating user:", error);
      toast.error(error.message || "Couldn't create this user. Check the details and try again.");
    } finally {
      setCreating(false);
    }
  };


  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    try {
      const { error } = await supabase.functions.invoke('manage-user-roles', {
        body: { action: 'set', userId, role: newRole }
      });

      if (error) throw error;

      toast.success("Role updated successfully");
      fetchUsers();
    } catch (error) {
      console.error("Error updating role:", error);
      toast.error("Couldn't update this user's role. Try again in a moment.");
    }
  };

  const handleEditUser = async (userId: string, updates: Partial<UserProfile>) => {
    try {
      const safeUpdates = Object.fromEntries(
        Object.entries(updates).filter(([, value]) => value !== undefined)
      );
      const { error } = await supabase.rpc('update_user_profile_for_management', {
        p_user_id: userId,
        p_updates: safeUpdates,
      });

      if (error) throw error;

      toast.success("User updated successfully");
      fetchUsers();
    } catch (error) {
      console.error("Error updating user:", error);
      toast.error("Couldn't save changes to this user. Try again in a moment.");
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('delete-user', {
        body: { userId }
      });

      if (error) throw error;

      toast.success("User deleted successfully");
      fetchUsers();
    } catch (error) {
      console.error("Error deleting user:", error);
      toast.error("Couldn't delete this user — they may still have orders or timeslips linked.");
    }
  };

  const filteredUsers = users.filter(user => {
    const matchesSearch = !searchTerm || 
      user.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.phone?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.company_name?.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesRole = filterRole === 'all' || getUserRoles(user).includes(filterRole as UserRole);
    const matchesStatus = filterStatus === 'all' || user.account_status === filterStatus;
    
    return matchesSearch && matchesRole && matchesStatus;
  });

  // Users come first, then address-book contacts (who have no role or status to filter on).
  const usersIncluded = showType !== "contacts";
  const contactsIncluded = showType !== "users" && filterRole === "all" && filterStatus === "all";
  const contactsHiddenByFilter = showType !== "users" && !contactsIncluded;

  const contactCountQuery = useQuery({
    queryKey: ["directory-contacts", "count", debouncedSearch],
    queryFn: () => countDirectoryContacts(debouncedSearch),
    enabled: contactsIncluded,
    placeholderData: keepPreviousData,
  });
  const contactCount = contactsIncluded ? contactCountQuery.data ?? 0 : 0;
  const win = directoryWindow({
    page: requestedPage,
    size: pageSize,
    userCount: usersIncluded ? filteredUsers.length : 0,
    contactCount,
  });
  const pageUsers = usersIncluded ? filteredUsers.slice(win.userFrom, win.userTo) : [];

  const contactPageQuery = useQuery({
    queryKey: ["directory-contacts", "page", debouncedSearch, win.contactFrom, win.contactTake],
    queryFn: () => fetchDirectoryContacts(debouncedSearch, win.contactFrom, win.contactTake),
    enabled: contactsIncluded && win.contactTake > 0,
    placeholderData: keepPreviousData,
  });
  const pageContacts = contactsIncluded && win.contactTake > 0 ? contactPageQuery.data ?? [] : [];

  const userEmails = new Set(users.map((u) => u.email?.toLowerCase()).filter(Boolean));
  const savedByLabel = (ownerId: string) => {
    const owner = users.find((u) => u.id === ownerId);
    return owner ? owner.company_name || owner.name || owner.email || null : null;
  };

  const saveContactMut = useMutation({
    mutationFn: ({ contact, edit }: { contact: Contact; edit: ContactEdit }) => updateContact(contact, edit),
    onSuccess: () => {
      toast.success("Contact updated");
      setEditingContact(null);
      queryClient.invalidateQueries({ queryKey: ["directory-contacts"] });
    },
    onError: (error: any) => {
      console.error("Error updating contact:", error?.code || "unknown");
      toast.error(
        error?.code === "23505"
          ? "That address book already has a contact with this email."
          : "Couldn't save this contact. Try again in a moment."
      );
    },
  });
  const deleteContactMut = useMutation({
    mutationFn: (id: string) => deleteContact(id),
    onSuccess: () => {
      toast.success("Contact deleted");
      queryClient.invalidateQueries({ queryKey: ["directory-contacts"] });
    },
    onError: () => toast.error("Couldn't delete this contact. Try again in a moment."),
  });

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      if (deleting.kind === "user") await handleDeleteUser(deleting.id);
      else await deleteContactMut.mutateAsync(deleting.id).catch(() => undefined);
    } finally {
      setDeleteBusy(false);
      setDeleting(null);
    }
  };

  const contactsFailed = contactsIncluded && (contactCountQuery.isError || contactPageQuery.isError);
  const contactsFirstLoad = contactsIncluded && win.contactTake > 0 && contactPageQuery.isLoading;
  const nothingMatches = win.total === 0 && !contactCountQuery.isLoading && !contactCountQuery.isError;
  const emptyMessage = searchTerm
    ? `Nobody matches "${searchTerm}". Check the spelling or clear the search.`
    : filterRole !== "all" || filterStatus !== "all"
      ? "Nobody matches these filters."
      : "No users or contacts yet.";
  const retryContacts = () => {
    contactCountQuery.refetch();
    contactPageQuery.refetch();
  };

  /** Quiet line under the name: only the unusual states, never "approved" or "active". */
  const userNote = (user: UserProfile): string | null => {
    const notes: string[] = [];
    if (user.account_status === "suspended") notes.push("Suspended");
    if (user.account_status === "rejected") notes.push("Rejected");
    if (getUserRoles(user).includes("driver") && user.is_active === false) notes.push("Inactive driver");
    return notes.join(" · ") || null;
  };

  /** Jobs the row implies, each starting with a verb; pressing one opens the user. */
  const userTodos = (user: UserProfile): string[] => {
    const todos: string[] = [];
    if (user.account_status === "pending") todos.push("Review account");
    if (getUserRoles(user).includes("driver") && user.is_active !== false) {
      const days = daysUntil(user.licence_expiry);
      if (days !== null && days < 0) todos.push("Renew licence");
      else if (!user.licence_front_path || !user.licence_back_path || !user.licence_check_code_path) todos.push("Add licence documents");
    }
    return todos;
  };

  const userActions = (user: UserProfile) => [
    { label: "Edit details", icon: Pencil, onSelect: () => setEditingUser(user) },
    ...(getUserRoles(user).includes("driver")
      ? [{ label: "Photo PIN", icon: KeyRound, onSelect: () => setPinDriver({ id: user.id, name: user.name || user.email || "this driver" }) }]
      : []),
    {
      label: "Delete user",
      icon: Trash2,
      destructive: true,
      onSelect: () => setDeleting({ kind: "user" as const, id: user.id, name: user.name || user.email || "this user", savedBy: null }),
    },
  ];

  const renderRoles = (user: UserProfile) => {
    const current = getUserRoles(user);
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-label={`Change roles for ${user.name || user.email || "user"}`}
            className="h-auto min-h-9 py-1 px-2 flex flex-wrap gap-1 max-w-[260px] justify-start"
          >
            {current.length === 0 ? (
              <span className="text-muted-foreground">No role</span>
            ) : (
              current.map(r => (
                <Badge key={r} variant="secondary" className="text-xs">
                  {ALL_ROLES.find(o => o.value === r)?.label || r}
                </Badge>
              ))
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-56 p-2" align="start">
          <div className="text-xs font-medium px-2 py-1 text-muted-foreground">Assign roles</div>
          <div className="space-y-1">
            {ALL_ROLES.map(opt => {
              const checked = current.includes(opt.value);
              return (
                <label key={opt.value} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-accent cursor-pointer">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) => {
                      const next = v
                        ? Array.from(new Set([...current, opt.value]))
                        : current.filter(r => r !== opt.value);
                      handleRolesChange(user.id, next);
                    }}
                  />
                  <span className="text-sm">{opt.label}</span>
                </label>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    );
  };

  return (
    <Layout>
      <div className="container mx-auto px-4 py-6 space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">User Management</h1>
            <p className="text-muted-foreground">Manage users and their roles</p>
          </div>
          <Button variant="outline" onClick={() => setCarriersDialogOpen(true)}>
            <Truck className="mr-2 h-4 w-4" />
            Check Shipday Carriers
          </Button>
        </div>

        <AbsenceApprovalsCard />

        {/* Create User Form */}
        <Card>
          <CardHeader>
            <CardTitle>Create New User</CardTitle>
            <CardDescription>Add a new user and assign their role</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    value={newUser.name}
                    onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                    placeholder="John Doe"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    placeholder="john@example.com"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    placeholder="••••••••"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role">Role</Label>
                  <Select value={newUser.role} onValueChange={(value) => setNewUser({ ...newUser, role: value as UserRole })}>
                    <SelectTrigger id="role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="driver">Driver</SelectItem>
                      <SelectItem value="mechanic">Mechanic</SelectItem>
                      <SelectItem value="route_planner">Route Planner</SelectItem>
                      <SelectItem value="sales">Sales</SelectItem>
                      <SelectItem value="loader">Loader</SelectItem>
                      <SelectItem value="b2b_customer">B2B Customer</SelectItem>
                      <SelectItem value="b2c_customer">B2C Customer</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {newUser.role === 'driver' && (
                <div className="space-y-4 rounded-md border p-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="new-phone">Phone</Label>
                      <Input
                        id="new-phone"
                        value={newUser.phone}
                        onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                        placeholder="07700 900123"
                      />
                      <p className="text-[11px] text-muted-foreground">Used for their Shipday driver record.</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="new-hourly-rate">Driver Hourly Rate (£)</Label>
                      <Input
                        id="new-hourly-rate"
                        type="number"
                        step="0.01"
                        min="0"
                        value={newUser.hourly_rate}
                        onChange={(e) => setNewUser({ ...newUser, hourly_rate: e.target.value })}
                        placeholder="11.00"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="new-workshop-rate">Workshop Hourly Rate (£)</Label>
                      <Input
                        id="new-workshop-rate"
                        type="number"
                        step="0.01"
                        min="0"
                        value={newUser.workshop_hourly_rate}
                        onChange={(e) => setNewUser({ ...newUser, workshop_hourly_rate: e.target.value })}
                        placeholder="Optional"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="new-licence-number">Licence Number</Label>
                      <Input
                        id="new-licence-number"
                        maxLength={32}
                        value={newUser.licence_number}
                        onChange={(e) => setNewUser({ ...newUser, licence_number: e.target.value.toUpperCase() })}
                        placeholder="e.g. SMITH901234AB9CD"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="new-licence-expiry">Licence Expiry</Label>
                      <Input
                        id="new-licence-expiry"
                        type="date"
                        value={newUser.licence_expiry}
                        onChange={(e) => setNewUser({ ...newUser, licence_expiry: e.target.value })}
                      />
                    </div>
                  </div>

                  <PendingLicenceUploads files={licenceFiles} onChange={setLicenceFiles} />

                  <p className="text-xs text-muted-foreground">
                    Two Shipday drivers will be created automatically: "{(newUser.name.trim().split(/\s+/)[0]) || 'First name'}" and "{(newUser.name.trim().split(/\s+/)[0]) || 'First name'} - Temp".
                  </p>
                </div>
              )}

              <Button type="submit" disabled={creating}>
                {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4" />}
                {creating ? 'Creating…' : 'Create User'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Users Table */}
        <Card>
          <CardHeader>
            <CardTitle>Users and contacts</CardTitle>
            <CardDescription>Everyone with a login, followed by address-book contacts who have none</CardDescription>
          </CardHeader>
          <CardContent>
            {/* Filters */}
            <div className="flex flex-col md:flex-row gap-4 mb-6">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name, email, phone, company or postcode..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); goToPage(1); }}
                  className="pl-10"
                />
              </div>
              <Select value={showType} onValueChange={(v) => setParams({ show: v === "all" ? null : v, page: null })}>
                <SelectTrigger className="w-full md:w-48" aria-label="Show users or contacts">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Users and contacts</SelectItem>
                  <SelectItem value="users">Users only</SelectItem>
                  <SelectItem value="contacts">Contacts only</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterRole} onValueChange={(v) => { setFilterRole(v); goToPage(1); }}>
                <SelectTrigger className="w-full md:w-48">
                  <SelectValue placeholder="Filter by role" />
                </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Roles</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="driver">Driver</SelectItem>
                    <SelectItem value="mechanic">Mechanic</SelectItem>
                    <SelectItem value="route_planner">Route Planner</SelectItem>
                    <SelectItem value="sales">Sales</SelectItem>
                    <SelectItem value="loader">Loader</SelectItem>
                    <SelectItem value="b2b_customer">B2B Customer</SelectItem>
                    <SelectItem value="b2c_customer">B2C Customer</SelectItem>
                  </SelectContent>
              </Select>
              <Select value={filterStatus} onValueChange={(v) => { setFilterStatus(v); goToPage(1); }}>
                <SelectTrigger className="w-full md:w-48">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {contactsHiddenByFilter && (
              <p className="text-sm text-muted-foreground mb-3">
                Contacts have no role or status, so they are hidden while one of those filters is on.
              </p>
            )}
            {loadError && users.length === 0 ? (
              <TableError message="Users didn't load." onRetry={fetchUsers} retrying={loading} />
            ) : loading && users.length === 0 ? (
              <>
                <div className="md:hidden"><CardListSkeleton rows={8} label="Loading users" /></div>
                <TableSkeleton
                  className="hidden md:block"
                  headers={["Person", "Role", "Company", "To do", "Joined", ""]}
                  rows={pageSize}
                  lines={2}
                  label="Loading users"
                />
              </>
            ) : (
              <RefreshMask active={loading || (contactsIncluded && contactPageQuery.isPlaceholderData && contactPageQuery.isFetching)}>
                {/* Phones: one card per person, nothing wider than the screen */}
                <ul className="divide-y md:hidden">
                  {pageUsers.map((user) => (
                    <li key={user.id} className="space-y-2 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <PersonCell name={user.name} email={user.email} phone={user.phone} note={userNote(user)} />
                        <RowActionsMenu recordName={user.name || user.email || "user"} actions={userActions(user)} />
                      </div>
                      {user.company_name && <div className="text-sm text-muted-foreground">{user.company_name}</div>}
                      <div className="flex flex-wrap items-center gap-2">
                        {renderRoles(user)}
                        {userTodos(user).map((t) => (
                          <TodoChip key={t} label={t} onClick={() => setEditingUser(user)} recordName={user.name || user.email || "user"} />
                        ))}
                      </div>
                    </li>
                  ))}
                  {pageContacts.map((contact) => (
                    <ContactCard
                      key={`contact-${contact.id}`}
                      contact={contact}
                      savedBy={savedByLabel(contact.user_id)}
                      hasLogin={!!contact.email && userEmails.has(contact.email.toLowerCase())}
                      onEdit={() => setEditingContact(contact)}
                      onDelete={() => setDeleting({ kind: "contact", id: contact.id, name: contact.name || "this contact", savedBy: savedByLabel(contact.user_id) })}
                    />
                  ))}
                  {contactsFailed && (
                    <li className="py-3"><TableError message="Contacts didn't load." onRetry={retryContacts} retrying={contactPageQuery.isFetching || contactCountQuery.isFetching} className="min-h-24 py-5" /></li>
                  )}
                  {contactsFirstLoad && <li><CardListSkeleton rows={Math.min(win.contactTake, 8)} label="Loading contacts" /></li>}
                  {nothingMatches && <li className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</li>}
                </ul>

                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Person</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Company</TableHead>
                        <TableHead>To do</TableHead>
                        <TableHead>Joined</TableHead>
                        <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pageUsers.map((user) => (
                        <TableRow key={user.id}>
                          <TableCell>
                            <PersonCell name={user.name} email={user.email} phone={user.phone} note={userNote(user)} />
                          </TableCell>
                          <TableCell>{renderRoles(user)}</TableCell>
                          <TableCell>{user.company_name || <span className="text-muted-foreground">—</span>}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1.5">
                              {userTodos(user).map((t) => (
                                <TodoChip key={t} label={t} onClick={() => setEditingUser(user)} recordName={user.name || user.email || "user"} />
                              ))}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{new Date(user.created_at).toLocaleDateString("en-GB")}</TableCell>
                          <TableCell className="text-right">
                            <RowActionsMenu recordName={user.name || user.email || "user"} actions={userActions(user)} />
                          </TableCell>
                        </TableRow>
                      ))}
                      {pageContacts.map((contact) => (
                        <ContactRow
                          key={`contact-${contact.id}`}
                          contact={contact}
                          savedBy={savedByLabel(contact.user_id)}
                          hasLogin={!!contact.email && userEmails.has(contact.email.toLowerCase())}
                          onEdit={() => setEditingContact(contact)}
                          onDelete={() => setDeleting({ kind: "contact", id: contact.id, name: contact.name || "this contact", savedBy: savedByLabel(contact.user_id) })}
                        />
                      ))}
                      {contactsFailed && (
                        <TableErrorRow colSpan={6} message="Contacts didn't load." onRetry={retryContacts} retrying={contactPageQuery.isFetching || contactCountQuery.isFetching} />
                      )}
                      {contactsFirstLoad && <TableSkeletonRows columns={6} rows={win.contactTake} lines={2} />}
                      {nothingMatches && <TableEmptyRow colSpan={6}>{emptyMessage}</TableEmptyRow>}
                    </TableBody>
                  </Table>
                </div>
                <DirectoryPager
                  win={win}
                  size={pageSize}
                  onPage={goToPage}
                  onSize={(s) => setParams({ size: s === 50 ? null : String(s), page: null })}
                />
              </RefreshMask>
            )}
          </CardContent>
        </Card>

        <DriverPhotoPinDialog driver={pinDriver} onClose={() => setPinDriver(null)} />

        <AlertDialog open={!!deleting} onOpenChange={(open) => !open && !deleteBusy && setDeleting(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                {deleting?.kind === "contact"
                  ? `This removes ${deleting.name} from ${deleting.savedBy ? `${deleting.savedBy}'s` : "the"} address book. Existing orders keep their own copy of the details. This cannot be undone.`
                  : `This deletes ${deleting?.name}'s login and profile. This cannot be undone.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
              <Button variant="destructive" disabled={deleteBusy} onClick={confirmDelete}>
                {deleteBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {deleteBusy ? "Deleting…" : `Delete ${deleting?.name ?? ""}`}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <EditUserDialog
          user={editingUser}
          isOpen={!!editingUser}
          onClose={() => setEditingUser(null)}
          onSave={handleEditUser}
          roles={editingUser ? getUserRoles(editingUser) : undefined}
        />

        <EditContactDialog
          contact={editingContact}
          saving={saveContactMut.isPending}
          onClose={() => setEditingContact(null)}
          onSave={(edit) => editingContact && saveContactMut.mutate({ contact: editingContact, edit })}
        />

        <ShipdayCarriersDialog
          open={carriersDialogOpen}
          onOpenChange={setCarriersDialogOpen}
          onLinkCarrier={async (carrierId, carrierName, slot) => {
            const driverName = prompt(`Enter the driver name to link carrier "${carrierName}" (ID: ${carrierId}) to${slot === 'temp' ? ' as their Temp entry' : ''}:`);
            if (!driverName) return;
            const driver = users.find(u => u.name?.toLowerCase().includes(driverName.toLowerCase()) && u.role === 'driver');
            if (!driver) {
              toast.error(`No driver found matching "${driverName}". Check the spelling and try again.`);
              return;
            }
            try {
              const updates = slot === 'temp'
                ? { shipday_temp_driver_id: String(carrierId), shipday_temp_driver_name: carrierName }
                : { shipday_driver_id: String(carrierId), shipday_driver_name: carrierName };
              const { data, error } = await supabase
                .from('profiles')
                .update(updates)
                .eq('id', driver.id)
                .select('id');
              if (error) throw error;
              if (!data?.length) throw new Error('No matching driver record was updated');
              toast.success(`Linked ${carrierName} (${carrierId}) to ${driver.name}${slot === 'temp' ? ' as Temp' : ''}`);
              fetchUsers();
            } catch (error) {
              console.error("Error linking carrier:", error);
              toast.error("Couldn't link this Shipday carrier to the driver. Check the name matches and try again.");
            }
          }}

        />
      </div>
    </Layout>
  );
};

export default UserManagement;
