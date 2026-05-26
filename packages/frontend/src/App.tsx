import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Toaster } from "sonner";

import AppLayout from "@/components/AppLayout";
import RequireProfile from "@/components/RequireProfile";
import { useSettingsStore } from "@/stores/settings-store";
import Bienvenida from "@/pages/Bienvenida";
import Clientes from "@/pages/Clientes";
import ConfigurarApiKey from "@/pages/ConfigurarApiKey";
import Inicio from "@/pages/Inicio";
import ListaPiezas from "@/pages/ListaPiezas";
import Perfil from "@/pages/Perfil";
import Presupuesto from "@/pages/Presupuesto";
import Procesando from "@/pages/Procesando";
import Proyectos from "@/pages/Proyectos";
import SubirFoto from "@/pages/SubirFoto";

const queryClient = new QueryClient();

function RequireApiKey({ children }: { children: React.ReactNode }) {
  const key = useSettingsStore((s) => s.geminiApiKey);
  if (!key) return <Navigate to="/configurar-api" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/configurar-api" element={<ConfigurarApiKey />} />
          <Route path="/bienvenida" element={<Bienvenida />} />
          <Route
            element={
              <RequireApiKey>
                <RequireProfile>
                  <AppLayout />
                </RequireProfile>
              </RequireApiKey>
            }
          >
            <Route path="/" element={<Inicio />} />
            <Route path="/proyectos" element={<Proyectos />} />
            <Route path="/clientes" element={<Clientes />} />
            <Route path="/perfil" element={<Perfil />} />
            <Route path="/proyecto/:id/subir-foto" element={<SubirFoto />} />
            <Route path="/proyecto/:id/procesando" element={<Procesando />} />
            <Route path="/proyecto/:id/lista-piezas" element={<ListaPiezas />} />
            <Route path="/proyecto/:id/presupuesto" element={<Presupuesto />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="top-center" richColors />
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}
