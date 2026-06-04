import AdminLayout from "@/components/admin/AdminLayout";
import AdminOverview from "@/components/admin/AdminOverview";
import AdminGameweeks from "@/components/admin/AdminGameweeks";
import AdminPlayers from "@/components/admin/AdminPlayers";
import AdminScoring from "@/components/admin/AdminScoring";
import AdminStats from "@/components/admin/AdminStats";
import AdminEntries from "@/components/admin/AdminEntries";
import AdminUsers from "@/components/admin/AdminUsers";
import AdminAgents from "@/components/admin/AdminAgents";
import AdminPrizes from "@/components/admin/AdminPrizes";
import AdminNotifications from "@/components/admin/AdminNotifications";
import AdminRoles from "@/components/admin/AdminRoles";
import AdminPipeline from "@/components/admin/AdminPipeline";
import AdminWcOverview from "@/components/admin/AdminWcOverview";
import AdminWcMatchdays from "@/components/admin/AdminWcMatchdays";
import AdminWcNations from "@/components/admin/AdminWcNations";
import AdminWcAnalytics from "@/components/admin/AdminWcAnalytics";
import { Routes, Route } from "react-router-dom";

const Admin = () => {
  return (
    <AdminLayout>
      <Routes>
        <Route index element={<AdminOverview />} />
        <Route path="gameweeks" element={<AdminGameweeks />} />
        <Route path="players" element={<AdminPlayers />} />
        <Route path="scoring" element={<AdminScoring />} />
        <Route path="stats" element={<AdminStats />} />
        <Route path="entries" element={<AdminEntries />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="agents" element={<AdminAgents />} />
        <Route path="prizes" element={<AdminPrizes />} />
        <Route path="notifications" element={<AdminNotifications />} />
        <Route path="roles" element={<AdminRoles />} />
        <Route path="pipeline" element={<AdminPipeline />} />
        <Route path="wc" element={<AdminWcOverview />} />
        <Route path="wc/matchdays" element={<AdminWcMatchdays />} />
        <Route path="wc/nations" element={<AdminWcNations />} />
        <Route path="wc/analytics" element={<AdminWcAnalytics />} />
      </Routes>
    </AdminLayout>
  );
};

export default Admin;
