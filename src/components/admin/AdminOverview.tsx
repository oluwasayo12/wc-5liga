import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { FileText, DollarSign, Users, CheckCircle, Wallet } from "lucide-react";

const AdminOverview = () => {
  const { data, isLoading } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => adminFetch("overview"),
  });

  const metrics = [
    { label: "Total Entries (GW)", value: data?.totalEntries ?? 0, icon: FileText, fmt: (v: number) => v.toLocaleString() },
    { label: "Revenue (GW)", value: data?.revenue ?? 0, icon: DollarSign, fmt: (v: number) => `₦${v.toLocaleString()}` },
    { label: "Active Subscribers", value: data?.activeUsers ?? 0, icon: Users, fmt: (v: number) => v.toLocaleString() },
    { label: "Total Wallet Balance", value: data?.totalWalletBalance ?? 0, icon: Wallet, fmt: (v: number) => `₦${v.toLocaleString()}` },
    { label: "Prize Pool", value: "Funded", icon: CheckCircle, fmt: () => "Funded" },
  ];

  return (
    <div>
      <h1 className="text-xl font-bold mb-6">Overview</h1>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        {metrics.map((m) => (
          <Card key={m.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{m.label}</CardTitle>
              <m.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">
                {isLoading ? "—" : typeof m.value === "number" ? m.fmt(m.value) : m.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Daily Entries (Last 14 Days)</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="h-64 bg-muted animate-pulse rounded" />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data?.dailyEntries || []}>
                <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} className="text-xs" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="hsl(209, 70%, 35%)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminOverview;
