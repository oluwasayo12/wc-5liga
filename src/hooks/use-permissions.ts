import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type Permission = {
  section: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
};

export function usePermissions(role: string | null) {
  return useQuery({
    queryKey: ["role-permissions", role],
    queryFn: async () => {
      if (!role) return [];
      const { data, error } = await supabase
        .from("role_permissions")
        .select("section, can_view, can_create, can_edit, can_delete")
        .eq("role_name", role);
      if (error) throw error;
      return (data || []) as Permission[];
    },
    enabled: !!role,
    staleTime: 60000,
  });
}

export function canView(permissions: Permission[], section: string): boolean {
  const perm = permissions.find((p) => p.section === section);
  return perm?.can_view ?? false;
}
