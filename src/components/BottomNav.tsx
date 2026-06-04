import { Link, useLocation } from "react-router-dom";
import { Home, Gamepad2, Trophy, FileText, User } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

const items = [
  { to: "/", icon: Home, label: "Home" },
  { to: "/play", icon: Gamepad2, label: "Play" },
  { to: "/leaderboard", icon: Trophy, label: "Board" },
  { to: "/my-entries", icon: FileText, label: "Entries" },
  { to: "/profile", icon: User, label: "Profile" },
];

const BottomNav = () => {
  const { pathname } = useLocation();
  const { user, role: userRole } = useAuth();

  const isStaff = userRole === "super_admin" || userRole === "admin" || userRole === "moderator";
  const isAdmin = userRole === "super_admin" || userRole === "admin";
  const filteredItems = isAdmin ? items.filter(i => i.to !== "/my-entries") : items;

  return (
    <nav className="fixed bottom-0 inset-x-0 z-50 border-t bg-background/95 backdrop-blur md:hidden safe-area-bottom">
      <div className="flex items-stretch h-14">
        {filteredItems.map(({ to, icon: Icon, label }) => {
          const active = pathname === to || (to !== "/" && pathname.startsWith(to));
          return (
            <Link
              key={to}
              to={to}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                active ? "text-primary" : "text-muted-foreground"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[10px] font-medium leading-none">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
