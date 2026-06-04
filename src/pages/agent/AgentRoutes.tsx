import AgentLayout from "@/components/agent/AgentLayout";
import AgentOverview from "@/pages/agent/AgentOverview";
import AgentDevices from "@/pages/agent/AgentDevices";
import AgentWallet from "@/pages/agent/AgentWallet";
import AgentEntries from "@/pages/agent/AgentEntries";
import AgentLeaderboard from "@/pages/agent/AgentLeaderboard";
import { Routes, Route, Navigate } from "react-router-dom";

const AgentRoutes = () => (
  <AgentLayout>
    <Routes>
      <Route path="dashboard" element={<AgentOverview />} />
      <Route path="devices" element={<AgentDevices />} />
      <Route path="wallet" element={<AgentWallet />} />
      <Route path="entries" element={<AgentEntries />} />
      <Route path="leaderboard" element={<AgentLeaderboard />} />
      <Route path="*" element={<Navigate to="/agent/dashboard" replace />} />
    </Routes>
  </AgentLayout>
);

export default AgentRoutes;
