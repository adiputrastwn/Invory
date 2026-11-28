"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createWarehouseAction,
  deleteWarehouseAction,
  updateWarehouseAction,
} from "@/actions/warehouses";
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

export type WarehouseRow = {
  id: string;
  code: string;
  name: string;
  address: string;
  active: boolean;
  used: boolean;
};

export function WarehousesClient({
  rows,
  canWrite,
}: {
  rows: WarehouseRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseRow | null>(null);
  const [deleting, setDeleting] = useState<WarehouseRow | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [active, setActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  function openCreate() {
    setEditing(null);
    setCode("");
    setName("");
    setAddress("");
    setActive(true);
    setModalOpen(true);
  }

  function openEdit(row: WarehouseRow) {
    setEditing(row);
    setCode(row.code);
    setName(row.name);
    setAddress(row.address);
    setActive(row.active);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = editing
        ? await updateWarehouseAction({
            id: editing.id,
            code,
            name,
            address,
            active,
          })
        : await createWarehouseAction({ code, name, address, active });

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
    const res = await deleteWarehouseAction(deleting.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message ?? "Gudang dihapus.");
    setDeleting(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {canWrite ? (
        <div className="flex justify-end">
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tambah Gudang
          </Button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada data gudang"
          description="Tambahkan gudang penyimpanan untuk mulai mengelola stok."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kode</TableHead>
                  <TableHead>Nama Gudang</TableHead>
                  <TableHead>Alamat</TableHead>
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
                    <TableCell className="text-muted-foreground">
                      {row.address || "-"}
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
                            title={
                              row.used
                                ? "Gudang sudah memiliki riwayat stok (M-7)"
                                : "Hapus gudang"
                            }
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
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Gudang" : "Tambah Gudang"}</DialogTitle>
            <DialogDescription>
              Kode gudang bersifat unik dan dipakai saat impor saldo awal.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="wh-code">Kode Gudang *</Label>
              <Input
                id="wh-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="GDG-01"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wh-name">Nama Gudang *</Label>
              <Input
                id="wh-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Gudang Utama"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wh-address">Alamat</Label>
              <Textarea
                id="wh-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <Label htmlFor="wh-active">Status Aktif</Label>
              <Switch
                id="wh-active"
                checked={active}
                onCheckedChange={setActive}
              />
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
        title="Hapus Gudang?"
        description={`Gudang "${deleting?.code} - ${deleting?.name}" akan dihapus.`}
        confirmLabel="Ya, Hapus"
        onConfirm={handleDelete}
      />
    </div>
  );
}
