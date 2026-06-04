import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/use-auth";
import Navbar from "@/components/Navbar";
import BottomNav from "@/components/BottomNav";
import InstallBanner from "@/components/InstallBanner";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Play from "./pages/Play";
import MyEntries from "./pages/MyEntries";
import Leaderboard from "./pages/Leaderboard";
import Profile from "./pages/Profile";
import Wallet from "./pages/Wallet";
import Admin from "./pages/Admin";
import AgentRegister from "./pages/AgentRegister";
import AgentLogin from "./pages/AgentLogin";
import AgentRoutes from "./pages/agent/AgentRoutes";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Unsubscribe from "./pages/Unsubscribe";
import TerminalSignIn from "./pages/terminal/TerminalSignIn";
import TerminalPlay from "./pages/terminal/TerminalPlay";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const AppShell = () => {
  const { pathname } = useLocation();
  // Terminal runs full-viewport — no global navbar/footer/install banner
  const isTerminal = pathname.startsWith("/terminal");

  if (isTerminal) {
    return (
      <Routes>
        <Route path="/terminal" element={<TerminalSignIn />} />
        <Route path="/terminal/play" element={<TerminalPlay />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    );
  }

  return (
    <>
      <Navbar />
      <div className="pb-14 md:pb-0">
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/play" element={<Play />} />
          <Route path="/my-entries" element={<MyEntries />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/unsubscribe" element={<Unsubscribe />} />
          <Route path="/agent/register" element={<AgentRegister />} />
          <Route path="/agent/login" element={<AgentLogin />} />
          <Route path="/agent/*" element={<AgentRoutes />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
      <BottomNav />
      <InstallBanner />
    </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
