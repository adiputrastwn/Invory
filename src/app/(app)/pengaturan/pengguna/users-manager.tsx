"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  adminResetPasswordAction,
  createUserAction,
  updateUserAction,
} from "@/actions/users";
import { formatDateTime } from "@/lib/format";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/rbac";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { StatusBadge } from "@/components/shared/status-badge";

export type UserRow = {
  id: string;
  name: string;
  email: string;
  roles: string[];
  active: boolean;
  createdAt: string;
};

type UsersManagerProps = {
  rows: UserRow[];
  currentUserId: string;
  canWrite: boolean;
};

function RoleCheckboxes({
  selected,
  onToggle,
}: {
  selected: Role[];
  onToggle: (role: Role) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2.5 pt-1">
      {ROLES.map((role) => {
        const checked = selected.includes(role);
        return (
          <label
            key={role}
            className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm cursor-pointer hover:bg-slate-50"
          >
            <Checkbox checked={checked} onCheckedChange={() => onToggle(role)} />
            <span>{ROLE_LABELS[role]}</span>
          </label>
        );
      })}
    </div>
  );
}

export function UsersManager({
  rows,
  currentUserId,
  canWrite,
}: UsersManagerProps) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserRow | null>(null);
  const [resetUser, setResetUser] = useState<UserRow | null>(null);

  // Create form state
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPassword, setCPassword] = useState("");
  const [cRoles, setCRoles] = useState<Role[]>(["sales"]);
  const [cActive, setCActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Edit form state
  const [eName, setEName] = useState("");
  const [eEmail, setEEmail] = useState("");
  const [eRoles, setERoles] = useState<Role[]>([]);
  const [eActive, setEActive] = useState(true);

  // Reset password state
  const [newPassword, setNewPassword] = useState("");

  function toggleRole(list: Role[], setList: (next: Role[]) => void, role: Role) {
    if (list.includes(role)) {
      setList(list.filter((r) => r !== role));
    } else {
      setList([...list, role]);
    }
  }

  function openEdit(row: UserRow) {
    setEditUser(row);
    setEName(row.name);
    setEEmail(row.email);
    setERoles(
      row.roles.filter((r): r is Role => (ROLES as readonly string[]).includes(r))
    );
    setEActive(row.active);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await createUserAction({
        name: cName,
        email: cEmail,
        password: cPassword,
        roles: cRoles,
        active: cActive,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Pengguna dibuat.");
      setCreateOpen(false);
      setCName("");
      setCEmail("");
      setCPassword("");
      setCRoles(["sales"]);
      setCActive(true);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdate(e: FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    setSubmitting(true);
    try {
      const res = await updateUserAction({
        id: editUser.id,
        name: eName,
        email: eEmail,
        roles: eRoles,
        active: eActive,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Pengguna diperbarui.");
      setEditUser(null);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetUser) return;
    setSubmitting(true);
    try {
      const res = await adminResetPasswordAction({
        id: resetUser.id,
        newPassword,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Password direset.");
      setResetUser(null);
      setNewPassword("");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {!canWrite ? (
        <Alert variant="info">
          <AlertDescription>
            Anda hanya memiliki akses lihat untuk daftar pengguna.
          </AlertDescription>
        </Alert>
      ) : (
        <div className="flex justify-end">
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Tambah Pengguna
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nama</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Peran</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Dibuat</TableHead>
                {canWrite ? <TableHead className="text-right">Aksi</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">
                    {row.name}
                    {row.id === currentUserId ? (
                      <Badge variant="outline" className="ml-2 text-[10px]">
                        Anda
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{row.email}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {row.roles.map((r) => (
                        <Badge key={r} variant="secondary">
                          {ROLE_LABELS[r as Role] ?? r}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge active={row.active} />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground tabular-nums">
                    {formatDateTime(row.createdAt)}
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
                          onClick={() => {
                            setResetUser(row);
                            setNewPassword("");
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Reset Password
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

      {/* Dialog Tambah Pengguna */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Pengguna</DialogTitle>
            <DialogDescription>
              Satu pengguna dapat memiliki lebih dari satu peran (AB-16).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="c-name">Nama Lengkap *</Label>
              <Input
                id="c-name"
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="c-email">Email *</Label>
              <Input
                id="c-email"
                type="email"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="c-pass">Password Awal *</Label>
              <Input
                id="c-pass"
                type="password"
                minLength={8}
                placeholder="Minimal 8 karakter"
                value={cPassword}
                onChange={(e) => setCPassword(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Peran (pilih minimal satu) *</Label>
              <RoleCheckboxes
                selected={cRoles}
                onToggle={(role) => toggleRole(cRoles, setCRoles, role)}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <Label htmlFor="c-active">Akun Aktif</Label>
              <Switch
                id="c-active"
                checked={cActive}
                onCheckedChange={setCActive}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Menyimpan..." : "Simpan Pengguna"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Edit Pengguna */}
      <Dialog open={Boolean(editUser)} onOpenChange={(o) => !o && setEditUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Pengguna</DialogTitle>
            <DialogDescription>
              Perbarui nama, email, peran, atau status aktif akun.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="e-name">Nama Lengkap *</Label>
              <Input
                id="e-name"
                value={eName}
                onChange={(e) => setEName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="e-email">Email *</Label>
              <Input
                id="e-email"
                type="email"
                value={eEmail}
                onChange={(e) => setEEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Peran (pilih minimal satu) *</Label>
              <RoleCheckboxes
                selected={eRoles}
                onToggle={(role) => toggleRole(eRoles, setERoles, role)}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <Label htmlFor="e-active">Akun Aktif</Label>
                <p className="text-xs text-muted-foreground">
                  Menonaktifkan akun akan langsung menghentikan semua sesi aktifnya.
                </p>
              </div>
              <Switch
                id="e-active"
                checked={eActive}
                onCheckedChange={setEActive}
                disabled={editUser?.id === currentUserId}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditUser(null)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Menyimpan..." : "Simpan Perubahan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Reset Password */}
      <Dialog open={Boolean(resetUser)} onOpenChange={(o) => !o && setResetUser(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Password Pengguna</DialogTitle>
            <DialogDescription>
              Atur ulang password untuk {resetUser?.name} ({resetUser?.email}).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="r-pass">Password Baru *</Label>
              <Input
                id="r-pass"
                type="password"
                minLength={8}
                placeholder="Minimal 8 karakter"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetUser(null)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Memproses..." : "Reset Password"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
