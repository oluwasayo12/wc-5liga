import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  isReady: boolean;
  role: string | null;
  profile: { display_name: string | null; wallet_balance: number; email: string | null; phone: string | null } | null;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, session: null, isLoading: true, isReady: false,
  role: null, profile: null, refreshProfile: async () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const [profile, setProfile] = useState<AuthContextType["profile"]>(null);

  const fetchUserData = useCallback(async (userId: string) => {
    const [profileRes, roleRes] = await Promise.all([
      supabase.from("profiles").select("display_name, wallet_balance, email, phone").eq("id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId).in("role", ["super_admin", "admin", "moderator"]).maybeSingle(),
    ]);
    setProfile(profileRes.data ? {
      display_name: profileRes.data.display_name,
      wallet_balance: profileRes.data.wallet_balance ?? 0,
      email: profileRes.data.email,
      phone: profileRes.data.phone,
    } : null);
    setRole(roleRes.data?.role ?? null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from("profiles").select("display_name, wallet_balance, email, phone").eq("id", user.id).maybeSingle();
    if (data) {
      setProfile({
        display_name: data.display_name,
        wallet_balance: data.wallet_balance ?? 0,
        email: data.email,
        phone: data.phone,
      });
    }
  }, [user]);

  // Fetch user data whenever user changes (separate from auth state listener)
  useEffect(() => {
    if (user) {
      fetchUserData(user.id).then(() => {
        setIsReady(true);
        setIsLoading(false);
      });
    } else {
      setProfile(null);
      setRole(null);
      // Only mark ready if we've attempted session restore
    }
  }, [user, fetchUserData]);

  useEffect(() => {
    let sessionChecked = false;

    // Set up listener FIRST — only update synchronous state, no async calls
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        if (!session?.user) {
          setIsLoading(false);
          setIsReady(true);
        }
      }
    );

    // THEN restore existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      sessionChecked = true;
      setSession(session);
      setUser(session?.user ?? null);
      if (!session?.user) {
        setIsLoading(false);
        setIsReady(true);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  return (
    <AuthContext.Provider value={{ user, session, isLoading, isReady, role, profile, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
