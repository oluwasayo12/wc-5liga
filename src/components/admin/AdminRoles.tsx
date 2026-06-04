import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { adminFetch } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Shield, Users2, Eye, Pencil, Trash2, PlusCircle, ClipboardList } from "lucide-react";
import { format } from "date-fns";

const SECTIONS = [
  "overview", "gameweeks", "players", "scoring",
  "entries", "users", "prizes", "notifications", "roles",
];

const SECTION_LABELS: Record<string, string> = {
  overview: "Overview",
  gameweeks: "Gameweeks",
  players: "Players/Squads",
  scoring: "Scoring",
  entries: "Entries",
  users: "Users",
  prizes: "Prizes",
  notifications: "Notifications",
  roles: "Role Management",
};

type Permission = {
  id: string;
  role_name: string;
  section: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
};

const AdminRoles = () => {
  const queryClient = useQueryClient();
  const [selectedRole, setSelectedRole] = useState<string>("admin");
  const [newRoleName, setNewRoleName] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const { data: permissions = [], isLoading } = useQuery({
    queryKey: ["role-permissions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("role_permissions")
        .select("*")
        .order("role_name")
        .order("section");
      if (error) throw error;
      return data as Permission[];
    },
  });

  const { data: userRoles = [] } = useQuery({
    queryKey: ["all-user-roles"],
    queryFn: async () => {
      const data = await adminFetch("list-roles");
      return data as { user_id: string; role: string; display_name: string; email: string }[];
    },
  });

  const roleNames = [...new Set(permissions.map((p) => p.role_name))];
  const rolePerms = permissions.filter((p) => p.role_name === selectedRole);

  const toggleMutation = useMutation({
    mutationFn: async ({ id, field, value }: { id: string; field: string; value: boolean }) => {
      await adminFetch("update-permission", { id, field, value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-permissions"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      toast.success("Permission updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createRoleMutation = useMutation({
    mutationFn: async (roleName: string) => {
      await adminFetch("create-role", { role_name: roleName });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["role-permissions"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      setCreateOpen(false);
      setNewRoleName("");
      toast.success("Role created");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const assignRoleMutation = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: string }) => {
      await adminFetch("assign-role", { user_id: userId, role });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["all-user-roles"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      toast.success("Role assigned");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeRoleMutation = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: string }) => {
      await adminFetch("remove-role", { user_id: userId, role });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["all-user-roles"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      toast.success("Role removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignEmail, setAssignEmail] = useState("");
  const [assignRole, setAssignRole] = useState("moderator");

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Role Management</h2>
          <p className="text-muted-foreground text-sm">Create custom roles and manage page/CRUD permissions</p>
        </div>
        <div className="flex gap-2">
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button size="sm"><Plus className="mr-1.5 h-4 w-4" /> New Role</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create Custom Role</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Role Name</Label>
                  <Input
                    placeholder="e.g. scorer, analyst"
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
                  />
                  <p className="text-xs text-muted-foreground">Lowercase, no spaces. Use underscores.</p>
                </div>
                <Button
                  className="w-full"
                  onClick={() => createRoleMutation.mutate(newRoleName)}
                  disabled={!newRoleName || createRoleMutation.isPending}
                >
                  {createRoleMutation.isPending ? "Creating…" : "Create Role"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline"><Users2 className="mr-1.5 h-4 w-4" /> Assign Role</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Assign Role to User</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>User Email</Label>
                  <Input
                    placeholder="user@example.com"
                    value={assignEmail}
                    onChange={(e) => setAssignEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Role</Label>
                  <Select value={assignRole} onValueChange={setAssignRole}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {roleNames.map((r) => (
                        <SelectItem key={r} value={r}>{r}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  className="w-full"
                  onClick={() => assignRoleMutation.mutate({ userId: assignEmail, role: assignRole })}
                  disabled={!assignEmail || assignRoleMutation.isPending}
                >
                  {assignRoleMutation.isPending ? "Assigning…" : "Assign Role"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Role selector */}
      <div className="flex gap-2 flex-wrap">
        {roleNames.map((role) => (
          <Button
            key={role}
            size="sm"
            variant={selectedRole === role ? "default" : "outline"}
            onClick={() => setSelectedRole(role)}
          >
            <Shield className="mr-1.5 h-3.5 w-3.5" />
            {role}
          </Button>
        ))}
      </div>

      {/* Permissions grid */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Permissions for "{selectedRole}"
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-3 px-2 font-medium">Section</th>
                  <th className="text-center py-3 px-2 font-medium"><Eye className="h-4 w-4 mx-auto" /></th>
                  <th className="text-center py-3 px-2 font-medium"><PlusCircle className="h-4 w-4 mx-auto" /></th>
                  <th className="text-center py-3 px-2 font-medium"><Pencil className="h-4 w-4 mx-auto" /></th>
                  <th className="text-center py-3 px-2 font-medium"><Trash2 className="h-4 w-4 mx-auto" /></th>
                </tr>
                <tr className="border-b text-xs text-muted-foreground">
                  <th></th>
                  <th className="text-center pb-2">View</th>
                  <th className="text-center pb-2">Create</th>
                  <th className="text-center pb-2">Edit</th>
                  <th className="text-center pb-2">Delete</th>
                </tr>
              </thead>
              <tbody>
                {rolePerms.map((perm) => (
                  <tr key={perm.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="py-3 px-2 font-medium">
                      {SECTION_LABELS[perm.section] || perm.section}
                    </td>
                    {(["can_view", "can_create", "can_edit", "can_delete"] as const).map((field) => (
                      <td key={field} className="text-center py-3 px-2">
                        <Switch
                          checked={perm[field]}
                          onCheckedChange={(val) =>
                            toggleMutation.mutate({ id: perm.id, field, value: val })
                          }
                          disabled={selectedRole === "super_admin"}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selectedRole === "super_admin" && (
            <p className="text-xs text-muted-foreground mt-3">Super Admin permissions cannot be modified.</p>
          )}
        </CardContent>
      </Card>

      {/* Users with roles */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Users with Roles</CardTitle>
        </CardHeader>
        <CardContent>
          {userRoles.length === 0 ? (
            <p className="text-muted-foreground text-sm">No role assignments found.</p>
          ) : (
            <div className="space-y-2">
              {userRoles.map((ur, i) => (
                <div key={i} className="flex items-center justify-between p-3 rounded-md border">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">
                      {(ur.display_name || ur.email || "U")[0].toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-medium">{ur.display_name || "Unknown"}</p>
                      <p className="text-xs text-muted-foreground">{ur.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={ur.role === "super_admin" ? "default" : "secondary"}>{ur.role}</Badge>
                    {ur.role !== "super_admin" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive h-7 w-7 p-0"
                        onClick={() => removeRoleMutation.mutate({ userId: ur.user_id, role: ur.role })}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      {/* Audit Log */}
      <AuditLogCard />
    </div>
  );
};

const AuditLogCard = () => {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: async () => {
      const data = await adminFetch("audit-logs");
      return data as { id: string; actor_email: string; action: string; target_type: string; target_id: string; details: any; created_at: string }[];
    },
  });

  const actionLabels: Record<string, string> = {
    create_role: "Created role",
    update_permission: "Updated permission",
    assign_role: "Assigned role",
    remove_role: "Removed role",
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <ClipboardList className="h-5 w-5" />
          Audit Log
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-6">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
          </div>
        ) : logs.length === 0 ? (
          <p className="text-muted-foreground text-sm">No audit entries yet.</p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {logs.map((log) => (
              <div key={log.id} className="flex items-start justify-between p-3 rounded-md border text-sm">
                <div>
                  <p className="font-medium">{actionLabels[log.action] || log.action}</p>
                  <p className="text-xs text-muted-foreground">
                    by {log.actor_email} — {log.details?.role_name && `role: ${log.details.role_name}`}
                    {log.details?.section && ` / ${log.details.section}`}
                    {log.details?.field && ` → ${log.details.field}=${String(log.details.value)}`}
                    {log.details?.email && ` (${log.details.email})`}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground whitespace-nowrap ml-3">
                  {format(new Date(log.created_at), "MMM d, HH:mm")}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default AdminRoles;
