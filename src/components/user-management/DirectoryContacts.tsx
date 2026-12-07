import React, { useEffect, useState } from "react";
import { TableCell, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RowActionsMenu } from "@/components/ui/table-states";
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import type { Contact, ContactEdit } from "@/services/contactService";
import type { DirectoryWindow } from "@/lib/directoryPaging";

export const PAGE_SIZES = [25, 50, 100];

/** Who the record is, in one cell: name, then email and phone in a quieter line, then anything unusual. */
export const PersonCell: React.FC<{
  name: string | null | undefined;
  email: string | null | undefined;
  phone: string | null | undefined;
  note?: string | null;
}> = ({ name, email, phone, note }) => (
  <div className="min-w-0">
    <div className="break-words font-medium">{name || email || "No name"}</div>
    {(email || phone) && (
      <div className="break-all text-xs text-muted-foreground">
        {[name ? email : null, phone].filter(Boolean).join(" · ")}
      </div>
    )}
    {note && <div className="text-xs font-medium text-destructive">{note}</div>}
  </div>
);

/** A job the row implies, starting with a verb. Quiet chip; the colour sits only in the dot. */
export const TodoChip: React.FC<{ label: string; recordName: string; onClick: () => void }> = ({ label, recordName, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={`${label}: ${recordName}`}
    className="inline-flex min-h-6 items-center gap-1.5 rounded-md border bg-card px-2 py-0.5 text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-status-waiting" />
    {label}
  </button>
);

type ContactProps = {
  contact: Contact;
  savedBy: string | null;
  hasLogin: boolean;
  onEdit: () => void;
  /** Asks the page to confirm, naming the contact. */
  onDelete: () => void;
};

const contactActions = (onEdit: () => void, onDelete: () => void) => [
  { label: "Edit details", icon: Pencil, onSelect: onEdit },
  { label: "Delete contact", icon: Trash2, destructive: true, onSelect: onDelete },
];

const contactKind = (hasLogin: boolean) => (hasLogin ? "Contact · also a user" : "Contact · no login");

export const ContactRow: React.FC<ContactProps> = ({ contact, savedBy, hasLogin, onEdit, onDelete }) => {
  const place = [contact.city, contact.postal_code].filter(Boolean).join(", ");
  return (
    <TableRow>
      <TableCell>
        <PersonCell name={contact.name} email={contact.email} phone={contact.phone} />
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">{contactKind(hasLogin)}</TableCell>
      <TableCell>
        <div className="text-sm">{place || <span className="text-muted-foreground">—</span>}</div>
        {savedBy && <div className="text-xs text-muted-foreground">Saved by {savedBy}</div>}
      </TableCell>
      <TableCell />
      <TableCell className="whitespace-nowrap text-muted-foreground">{new Date(contact.created_at).toLocaleDateString("en-GB")}</TableCell>
      <TableCell className="text-right">
        <RowActionsMenu recordName={contact.name || "contact"} actions={contactActions(onEdit, onDelete)} />
      </TableCell>
    </TableRow>
  );
};

/** Phone layout of a contact: identity and menu on top, then the details. */
export const ContactCard: React.FC<ContactProps> = ({ contact, savedBy, hasLogin, onEdit, onDelete }) => {
  const place = [contact.city, contact.postal_code].filter(Boolean).join(", ");
  return (
    <li className="space-y-1 py-3">
      <div className="flex items-start justify-between gap-2">
        <PersonCell name={contact.name} email={contact.email} phone={contact.phone} />
        <RowActionsMenu recordName={contact.name || "contact"} actions={contactActions(onEdit, onDelete)} />
      </div>
      <div className="text-xs text-muted-foreground">
        {[contactKind(hasLogin), place, savedBy ? `Saved by ${savedBy}` : null].filter(Boolean).join(" · ")}
      </div>
    </li>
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
    <div className="flex flex-wrap items-center gap-2">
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
