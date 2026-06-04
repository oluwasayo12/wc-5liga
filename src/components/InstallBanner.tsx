import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { X, Download } from "lucide-react";

const InstallBanner = () => {
  const [show, setShow] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    // Only show after 2nd visit
    const visits = parseInt(localStorage.getItem("5liga_visits") || "0") + 1;
    localStorage.setItem("5liga_visits", String(visits));

    if (visits < 2) return;
    if (localStorage.getItem("5liga_install_dismissed")) return;

    // Check if already installed
    if (window.matchMedia("(display-mode: standalone)").matches) return;

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const result = await deferredPrompt.userChoice;
    if (result.outcome === "accepted") setShow(false);
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    setShow(false);
    localStorage.setItem("5liga_install_dismissed", "1");
  };

  if (!show) return null;

  return (
    <div className="fixed bottom-16 md:bottom-4 inset-x-4 z-50 max-w-md mx-auto">
      <div className="flex items-center gap-3 p-3 rounded-lg bg-primary text-primary-foreground shadow-lg">
        <Download className="h-5 w-5 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Install 5Liga</p>
          <p className="text-xs opacity-80">Faster access from your home screen</p>
        </div>
        <Button size="sm" variant="secondary" onClick={handleInstall}>Install</Button>
        <button onClick={handleDismiss} className="p-1 opacity-70 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export default InstallBanner;
