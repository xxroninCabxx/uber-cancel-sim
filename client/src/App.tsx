import { Router, Switch, Route } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Simulator from "@/pages/Simulator";
import NotFound from "@/pages/not-found";

export default function App() {
  return (
    <TooltipProvider>
      <Router hook={useHashLocation}>
        <Switch>
          <Route path="/" component={Simulator} />
          <Route component={NotFound} />
        </Switch>
      </Router>
      <Toaster />
    </TooltipProvider>
  );
}
