import { Button } from "@/components/ui/button";
import { Delete } from "lucide-react";

interface NumericKeypadProps {
  onDigit: (d: string) => void;
  onBackspace: () => void;
  onClear?: () => void;
}

const KEYS: (string | "back" | "clear")[] = [
  "1", "2", "3",
  "4", "5", "6",
  "7", "8", "9",
  "clear", "0", "back",
];

export const NumericKeypad = ({ onDigit, onBackspace, onClear }: NumericKeypadProps) => {
  return (
    <div className="grid grid-cols-3 gap-3 w-full max-w-md mx-auto">
      {KEYS.map((k) => {
        if (k === "back") {
          return (
            <Button
              key="back"
              type="button"
              variant="secondary"
              size="lg"
              className="h-20 text-2xl"
              onClick={onBackspace}
              aria-label="Backspace"
            >
              <Delete className="!h-7 !w-7" />
            </Button>
          );
        }
        if (k === "clear") {
          return (
            <Button
              key="clear"
              type="button"
              variant="ghost"
              size="lg"
              className="h-20 text-base"
              onClick={onClear}
            >
              Clear
            </Button>
          );
        }
        return (
          <Button
            key={k}
            type="button"
            variant="outline"
            size="lg"
            className="h-20 text-3xl font-semibold"
            onClick={() => onDigit(k)}
          >
            {k}
          </Button>
        );
      })}
    </div>
  );
};
