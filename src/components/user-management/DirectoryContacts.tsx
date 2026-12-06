import React, { useEffect, useState } from "react";
import { TableCell, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import type { Contact, ContactEdit } from "@/services/contactService";
import type { DirectoryWindow } from "@/lib/directoryPaging";

export const PAGE_SIZES = [25, 50, 100];

export const ContactRow: React.FC<{
  contact: Contact;
  savedBy: string | null;
  hasLogin: boolean;
  onEdit: () => void;
  onDelete: () => void;
}> = ({ contact, savedBy, hasLogin, onEdit, onDelete }) => {
  const place = [contact.city, contact.postal_code].filter(Boolean).join(", ");
  return (
    <TableRow>
      <TableCell className="font-medium">{contact.name || "N/A"}</TableCell>
      <TableCell>{contact.email || "—"}</TableCell>
      <TableCell>{contact.phone || "—"}</TableCell>
      <TableCell>
        <Badge variant="outline" className="text-xs">
          {hasLogin ? "Contact · also a user" : "Contact · no login"}
        </Badge>
      </TableCell>
      <TableCell>—</TableCell>
      <TableCell>
        <div className="text-sm">{place || "—"}</div>
        {savedBy && <div className="text-xs text-muted-foreground">Saved by {savedBy}</div>}
      </TableCell>
      <TableCell>—</TableCell>
      <TableCell>{new Date(contact.created_at).toLocaleDateString()}</TableCell>
      <TableCell className="text-right">
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onEdit} aria-label={`Edit contact ${contact.name}`}>
            <Pencil className="h-4 w-4" />
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" size="sm" aria-label={`Delete contact ${contact.name}`}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete contact</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes {contact.name} from {savedBy ? `${savedBy}'s` : "the"} address book. Existing orders keep
                  their own copy of the details. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={onDelete}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </TableCell>
    </TableRow>
  );
};

const EMPTY: ContactEdit = { name: "", email: "", phone: "", street: "", city: "", postal_code: "" };

export const EditContactDialog: React.FC<{
  contact: Contact | null;
  saving: boolean;
  onClose: () => void;
  onSave: (edit: ContactEdit) => void;
}> = ({ contact, saving, onClose, onSave }) => {
  const [form, setForm] = useState<ContactEdit>(EMPTY);

  useEffect(() => {
    if (contact) {
      setForm({
        name: contact.name || "",
        email: contact.email || "",
        phone: contact.phone || "",
        street: contact.street || "",
        city: contact.city || "",
        postal_code: contact.postal_code || "",
      });
    }
  }, [contact]);

  const field = (key: keyof ContactEdit, label: string, type = "text") => (
    <div className="space-y-2">
      <Label htmlFor={`contact-${key}`}>{label}</Label>
      <Input
        id={`contact-${key}`}
        type={type}
        value={form[key] ?? ""}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <Dialog open={!!contact} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit contact</DialogTitle>
          <DialogDescription>
            Address-book entry with no login. Changes apply to future bookings only.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (form.name.trim()) onSave(form);
          }}
        >
          {field("name", "Name")}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {field("email", "Email", "email")}
            {field("phone", "Phone", "tel")}
          </div>
          {field("street", "Street")}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {field("city", "Town / city")}
            {field("postal_code", "Postcode")}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving || !form.name.trim()}>
              {saving ? "Saving…" : "Save contact"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export const DirectoryPager: React.FC<{
  win: DirectoryWindow;
  size: number;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}> = ({ win, size, onPage, onSize }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4">
    <p className="text-sm text-muted-foreground" data-testid="directory-showing">
      {win.total === 0
        ? "Nothing matches"
        : `Showing ${win.showingFrom.toLocaleString()}–${win.showingTo.toLocaleString()} of ${win.total.toLocaleString()}`}
    </p>
    <div className="flex items-center gap-2">
      <Select value={String(size)} onValueChange={(v) => onSize(Number(v))}>
        <SelectTrigger className="w-32" aria-label="Rows per page">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PAGE_SIZES.map((s) => (
            <SelectItem key={s} value={String(s)}>{s} per page</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button variant="outline" size="sm" disabled={win.page <= 1} onClick={() => onPage(win.page - 1)}>
        <ChevronLeft className="h-4 w-4" />
        Previous
      </Button>
      <span className="text-sm tabular-nums whitespace-nowrap">
        Page {win.page} of {win.totalPages.toLocaleString()}
      </span>
      <Button variant="outline" size="sm" disabled={win.page >= win.totalPages} onClick={() => onPage(win.page + 1)}>
        Next
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  </div>
);
