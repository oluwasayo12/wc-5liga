import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { User, Menu, X, Wallet, LogOut, Shield, ChevronDown } from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const navLinks = [
  { label: "Home", to: "/" },
  { label: "Play", to: "/play" },
  { label: "Leaderboard", to: "/leaderboard" },
  { label: "My Entries", to: "/my-entries" },
];

const Logo = () => (
  <Link to="/" className="flex items-center gap-0.5 text-2xl font-black tracking-tight">
    <span className="text-primary">5</span>
    <span className="text-accent">Liga</span>
  </Link>
);

const Navbar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, role: userRole, profile } = useAuth();


  const isStaff = userRole === "super_admin" || userRole === "admin" || userRole === "moderator";
  const isAdmin = userRole === "super_admin" || userRole === "admin";
  const displayName = profile?.display_name || user?.user_metadata?.display_name || user?.email || "Player";
  const walletBalance = profile?.wallet_balance ?? 0;
  const initial = displayName ? displayName[0].toUpperCase() : "P";

  const handleLogout = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    toast.success("Logged out");
    navigate("/");
  };

  return (
    <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="container flex h-16 items-center justify-between">
        <Logo />

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-6">
          {navLinks.filter(link => !(isAdmin && link.to === "/my-entries")).map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`text-sm font-medium transition-colors hover:text-primary ${
                location.pathname === link.to ? "text-primary" : "text-muted-foreground"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2">
          {user ? (
            <>
              {isStaff && (
                <Link to="/admin">
                  <Button size="sm" variant="outline">
                    <Shield className="mr-1.5 h-4 w-4" />
                    Admin
                  </Button>
                </Link>
              )}
              {!isAdmin && (
                <Link to="/wallet">
                  <Button size="sm" variant="outline">
                    <Wallet className="mr-1.5 h-4 w-4" />
                    ₦{Number(walletBalance).toLocaleString()}
                  </Button>
                </Link>
              )}

              {/* Profile dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="ghost" className="flex items-center gap-1.5 px-2">
                    <span className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">
                      {initial}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <div className="px-2 py-1.5">
                    <p className="text-sm font-medium truncate">{displayName}</p>
                    {userRole && (
                      <p className="text-xs text-muted-foreground capitalize">{userRole.replace("_", " ")}</p>
                    )}
                    {!isAdmin && <p className="text-xs font-semibold text-primary mt-0.5">₦{Number(walletBalance).toLocaleString()}</p>}
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate("/profile")}>
                    <User className="mr-2 h-4 w-4" /> Profile
                  </DropdownMenuItem>
                  {!isAdmin && (
                    <DropdownMenuItem onClick={() => navigate("/wallet")}>
                      <Wallet className="mr-2 h-4 w-4" /> Wallet
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
                    <LogOut className="mr-2 h-4 w-4" /> Logout
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button size="sm" variant="ghost" onClick={handleLogout} className="text-muted-foreground hover:text-destructive">
                <LogOut className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <Link to="/login">
              <Button size="sm">
                <User className="mr-1.5 h-4 w-4" />
                Login
              </Button>
            </Link>
          )}
        </div>

        {/* Mobile toggle */}
        <button className="md:hidden p-2" onClick={() => setMobileOpen(!mobileOpen)}>
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t bg-background px-4 pb-4">
          <nav className="flex flex-col gap-3 pt-3">
            {navLinks.filter(link => !(isAdmin && link.to === "/my-entries")).map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMobileOpen(false)}
                className={`text-sm font-medium py-2 ${
                  location.pathname === link.to ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {link.label}
              </Link>
            ))}
            {user ? (
              <>
                {isStaff && (
                  <Link to="/admin" onClick={() => setMobileOpen(false)}>
                    <Button size="sm" variant="outline" className="w-full">
                      <Shield className="mr-1.5 h-4 w-4" /> Admin
                    </Button>
                  </Link>
                )}
                {!isAdmin && (
                  <Link to="/wallet" onClick={() => setMobileOpen(false)}>
                    <Button size="sm" variant="outline" className="w-full">
                      <Wallet className="mr-1.5 h-4 w-4" /> Wallet
                    </Button>
                  </Link>
                )}
                <Link to="/profile" onClick={() => setMobileOpen(false)}>
                  <Button size="sm" variant="ghost" className="w-full">
                    <User className="mr-1.5 h-4 w-4" /> Profile
                  </Button>
                </Link>
                <Button size="sm" variant="destructive" className="w-full" onClick={() => { setMobileOpen(false); handleLogout(); }}>
                  <LogOut className="mr-1.5 h-4 w-4" /> Logout
                </Button>
              </>
            ) : (
              <Link to="/login" onClick={() => setMobileOpen(false)}>
                <Button size="sm" className="w-full">Login</Button>
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
};

export default Navbar;
