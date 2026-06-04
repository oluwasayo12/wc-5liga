import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Send, MessageSquare } from "lucide-react";

const TEMPLATES = [
  {
    id: "gw-reminder",
    label: "GW Reminder",
    message: "⚽ 5Liga Alert! GW{n} closes in 2 hours. Submit your dream team now and win up to ₦100,000! Play at 5liga.com",
  },
  {
    id: "points-update",
    label: "Points Notification",
    message: "🏆 5Liga Update! GW{n} has been scored. Check your points and ranking now at 5liga.com/my-entries",
  },
  {
    id: "prize-winner",
    label: "Prize Winner",
    message: "🎉 Congratulations! You won ₦{amount} in 5Liga GW{n}! Your prize has been credited. Keep playing at 5liga.com",
  },
];

const AdminNotifications = () => {
  const [template, setTemplate] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const handleTemplateChange = (id: string) => {
    setTemplate(id);
    const t = TEMPLATES.find((t) => t.id === id);
    if (t) setMessage(t.message);
  };

  const handleSend = () => {
    setSending(true);
    const timestamp = new Date().toLocaleString();
    setTimeout(() => {
      const entry = `[${timestamp}] Broadcast sent: "${message.slice(0, 60)}..." — Delivered to all subscribers`;
      setLog((prev) => [entry, ...prev]);
      toast.success("Broadcast SMS sent (mock)");
      setSending(false);
    }, 1500);
  };

  return (
    <div>
      <h1 className="text-xl font-bold mb-4">Notifications</h1>

      <div className="max-w-xl space-y-4">
        <div>
          <label className="text-sm font-medium mb-1 block">Template</label>
          <Select value={template} onValueChange={handleTemplateChange}>
            <SelectTrigger><SelectValue placeholder="Choose a template..." /></SelectTrigger>
            <SelectContent>
              {TEMPLATES.map((t) => (
                <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <label className="text-sm font-medium mb-1 block">Message</label>
          <Textarea
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Type your broadcast message..."
          />
          <p className="text-xs text-muted-foreground mt-1">{message.length} characters</p>
        </div>

        {message && (
          <div className="border rounded-lg p-4 bg-muted/30">
            <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
              <MessageSquare className="h-3 w-3" /> Preview
            </p>
            <p className="text-sm">{message}</p>
          </div>
        )}

        <Button onClick={handleSend} disabled={!message.trim() || sending} className="w-full">
          <Send className="h-4 w-4 mr-2" />
          {sending ? "Sending…" : "Send to all subscribers"}
        </Button>
      </div>

      {log.length > 0 && (
        <div className="mt-8">
          <h2 className="text-sm font-semibold mb-2">Send Log</h2>
          <div className="border rounded-lg divide-y">
            {log.map((entry, i) => (
              <div key={i} className="px-4 py-2 text-xs text-muted-foreground font-mono">{entry}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminNotifications;
