"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createSupplierAction,
  deleteSupplierAction,
  updateSupplierAction,
} from "@/actions/suppliers";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";

export type SupplierRow = {
  id: string;
  code: string;
  name: string;
  address: string;
  npwp: string;
  termDays: number;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  active: boolean;
  used: boolean;
};

export function SuppliersClient({
  rows,
  defaultTermDays,
  canWrite,
}: {
  rows: SupplierRow[];
  defaultTermDays: number;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierRow | null>(null);
  const [deleting, setDeleting] = useState<SupplierRow | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [npwp, setNpwp] = useState("");
  const [termDays, setTermDays] = useState(String(defaultTermDays));
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [active, setActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  function openCreate() {
    setEditing(null);
    setCode("");
    setName("");
    setAddress("");
    setNpwp("");
    setTermDays(String(defaultTermDays));
    setContactName("");
    setContactPhone("");
    setContactEmail("");
    setActive(true);
    setModalOpen(true);
  }

  function openEdit(row: SupplierRow) {
    setEditing(row);
    setCode(row.code);
    setName(row.name);
    setAddress(row.address);
    setNpwp(row.npwp);
    setTermDays(String(row.termDays));
    setContactName(row.contactName);
    setContactPhone(row.contactPhone);
    setContactEmail(row.contactEmail);
    setActive(row.active);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        code,
        name,
        address,
        npwp,
        termDays: Number(termDays || defaultTermDays),
        contactName,
        contactPhone,
        contactEmail,
        active,
      };
      const res = editing
        ? await updateSupplierAction({ id: editing.id, ...payload })
        : await createSupplierAction(payload);

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(res.message ?? "Berhasil disimpan.");
      setModalOpen(false);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    const res = await deleteSupplierAction(deleting.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Pemasok dihapus.");
    setDeleting(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {canWrite ? (
        <div className="flex justify-end">
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tambah Pemasok
          </Button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada data pemasok"
          description="Tambahkan pemasok untuk keperluan Purchase Order dan penerimaan barang."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kode</TableHead>
                  <TableHead>Nama Pemasok</TableHead>
                  <TableHead>Kontak</TableHead>
                  <TableHead>NPWP</TableHead>
                  <TableHead className="text-right">Termin</TableHead>
                  <TableHead>Status</TableHead>
                  {canWrite ? <TableHead className="text-right">Aksi</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      {row.code}
                    </TableCell>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.contactName || "-"}
                      {row.contactPhone ? ` · ${row.contactPhone}` : ""}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.npwp || "-"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.termDays} hari
                    </TableCell>
                    <TableCell>
                      <StatusBadge active={row.active} />
                    </TableCell>
                    {canWrite ? (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(row)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={row.used}
                            onClick={() => setDeleting(row)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Pemasok" : "Tambah Pemasok"}</DialogTitle>
            <DialogDescription>
              Lengkapi identitas vendor, termin pembayaran, dan kontak UP.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sup-code">Kode Pemasok *</Label>
                <Input
                  id="sup-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="SUP-001"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-name">Nama Pemasok *</Label>
                <Input
                  id="sup-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="CV Sumber Makmur"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-npwp">NPWP</Label>
                <Input
                  id="sup-npwp"
                  value={npwp}
                  onChange={(e) => setNpwp(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-term">Termin (Hari)</Label>
                <Input
                  id="sup-term"
                  type="number"
                  min={0}
                  max={365}
                  value={termDays}
                  onChange={(e) => setTermDays(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="sup-addr">Alamat</Label>
                <Textarea
                  id="sup-addr"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-cname">Nama Kontak / UP</Label>
                <Input
                  id="sup-cname"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-cphone">Telepon</Label>
                <Input
                  id="sup-cphone"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-cemail">Email</Label>
                <Input
                  id="sup-cemail"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <Label htmlFor="sup-active">Status Aktif</Label>
                <Switch
                  id="sup-active"
                  checked={active}
                  onCheckedChange={setActive}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Hapus Pemasok?"
        description={`Pemasok "${deleting?.code} - ${deleting?.name}" akan dihapus.`}
        confirmLabel="Ya, Hapus"
        onConfirm={handleDelete}
      />
    </div>
  );
}
