import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";
import { LoginScreen } from "@/features/auth/LoginScreen";
import { PixelToastProvider } from "@/components/PixelToast";
import { AppShell } from "@/app/AppShell";
import { HomeScreen } from "@/features/home/HomeScreen";
import { AddScreen } from "@/features/add/AddScreen";
import { HistoryScreen } from "@/features/history/HistoryScreen";
import { SavingsScreen } from "@/features/savings/SavingsScreen";
import { RecurringScreen } from "@/features/recurring/RecurringScreen";
import { SettingsScreen } from "@/features/settings/SettingsScreen";
import { CategoriesScreen } from "@/features/settings/CategoriesScreen";
import { PixelIcon } from "@/components/PixelIcon";

function BootScreen({ label }: { label: string }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4">
      <PixelIcon name="wallet" size={32} color="var(--color-lime)" />
      <p className="pp-label animate-pulse">{label}</p>
    </div>
  );
}

function Router() {
  const { session, loading, booting } = useAuth();

  if (loading) return <BootScreen label="Loading" />;
  if (!session) return <LoginScreen />;
  // The boot sequence seeds categories and materialises recurring transactions;
  // rendering Home mid-way would flash an empty state that is about to fill in.
  if (booting) return <BootScreen label="Syncing" />;

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomeScreen />} />
        <Route path="add" element={<AddScreen />} />
        <Route path="history" element={<HistoryScreen />} />
        <Route path="savings" element={<SavingsScreen />} />
        <Route path="recurring" element={<RecurringScreen />} />
        <Route path="settings" element={<SettingsScreen />} />
        <Route path="categories" element={<CategoriesScreen />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <PixelToastProvider>
          <Router />
        </PixelToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
