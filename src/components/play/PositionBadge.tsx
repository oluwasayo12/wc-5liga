import { Badge } from "@/components/ui/badge";
import { Position, POSITION_COLORS } from "@/lib/team-types";

interface PositionBadgeProps {
  position: string;
}

const PositionBadge = ({ position }: PositionBadgeProps) => {
  const colors = POSITION_COLORS[position as Position] || "bg-muted text-muted-foreground";
  return (
    <Badge variant="outline" className={`text-xs font-semibold border ${colors}`}>
      {position}
    </Badge>
  );
};

export default PositionBadge;
