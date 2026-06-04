import { Button } from "@/components/ui/button";
import { Share2, Copy, Check } from "lucide-react";
import { useState } from "react";
import { Player, Gameweek } from "@/lib/team-types";
import PositionBadge from "./PositionBadge";
import { toast } from "sonner";

interface ShareCardProps {
  team: Player[];
  gameweek: Gameweek;
  ticketNumber: string;
}

const ShareCard = ({ team, gameweek, ticketNumber }: ShareCardProps) => {
  const [copied, setCopied] = useState(false);

  const shareText = `🏆 I'm playing 5Liga!\n\n${gameweek.league} GW${gameweek.gw_number}\n${team.map((p) => `⚽ ${p.name} (${p.club})`).join("\n")}\n\nTicket: ${ticketNumber}\nCan you beat my team? 👉 5liga.com`;

  const shareUrl = "https://5liga.com";

  const handleWhatsApp = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    window.open(url, "_blank");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      toast.success("Copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy");
    }
  };

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-center mb-3">
        <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Share Your Team</p>
      </div>

      {/* Preview card */}
      <div className="rounded-md bg-accent p-4 mb-4">
        <div className="text-center mb-3">
          <p className="font-bold text-accent-foreground text-lg">5Liga</p>
          <p className="text-xs text-accent-foreground/70">
            {gameweek.league} · GW{gameweek.gw_number}
          </p>
        </div>
        <div className="space-y-1.5">
          {team.map((p) => (
            <div key={p.id} className="flex items-center gap-2 text-sm text-accent-foreground">
              <PositionBadge position={p.position} />
              <span className="font-medium">{p.name}</span>
              <span className="text-xs opacity-70 ml-auto">{p.club}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 text-center">
          <span className="font-mono text-xs bg-accent-foreground/10 px-2 py-1 rounded text-accent-foreground">
            {ticketNumber}
          </span>
        </div>
      </div>

      <div className="flex gap-2">
        <Button onClick={handleWhatsApp} className="flex-1 bg-[#25D366] hover:bg-[#20bd5a] text-white" size="sm">
          <Share2 className="h-4 w-4 mr-1" /> WhatsApp
        </Button>
        <Button onClick={handleCopy} variant="outline" className="flex-1" size="sm">
          {copied ? <Check className="h-4 w-4 mr-1" /> : <Copy className="h-4 w-4 mr-1" />}
          {copied ? "Copied" : "Copy Link"}
        </Button>
      </div>
    </div>
  );
};

export default ShareCard;
