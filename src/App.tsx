import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { NavBar } from "./components/NavBar";
import { Scene } from "./components/Scene";
import { UpdateNotice } from "./components/UpdateNotice";
import { WindowFrame } from "./components/WindowFrame";
import { useGamepad } from "./lib/gamepad";
import { useTheme } from "./lib/theme";
import { useAppStore } from "./store/appStore";
import { DevComponents } from "./screens/DevComponents";
import { Forums } from "./screens/Forums";
import { GameDetail } from "./screens/GameDetail";
import { LaunchScreen } from "./screens/LaunchScreen";
import { Library } from "./screens/Library";
import { Login } from "./screens/Login";
import { Profile } from "./screens/Profile";
import { Settings } from "./screens/Settings";
import styles from "./App.module.css";

/** El inicio se muestra mientras no haya sesión (Steam o perfil local) o plataformas vinculadas (§6.1). */
function RequireLinked() {
  const linked = useAppStore((s) => s.linkedPlatforms);
  const username = useAppStore((s) => s.username);
  return linked.length > 0 && username ? <Outlet /> : <Navigate to="/login" replace />;
}

function MainLayout() {
  return (
    <div className={styles.shell}>
      <NavBar />
      <main className={styles.main}>
        <Outlet />
      </main>
      <UpdateNotice />
    </div>
  );
}

export function App() {
  useTheme();
  useGamepad();
  return (
    <BrowserRouter>
      <Scene />
      <WindowFrame />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dev/componentes" element={<DevComponents />} />
        <Route element={<RequireLinked />}>
          <Route element={<MainLayout />}>
            <Route path="/biblioteca" element={<Library />} />
            <Route path="/juego/:id" element={<GameDetail />} />
            <Route path="/foros" element={<Forums />} />
            <Route path="/configuraciones" element={<Settings />} />
            <Route path="/perfil" element={<Profile />} />
          </Route>
          <Route path="/cargando/:id" element={<LaunchScreen />} />
        </Route>
        <Route path="*" element={<Navigate to="/biblioteca" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
