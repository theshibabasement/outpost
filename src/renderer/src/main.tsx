import { createRoot } from "react-dom/client";
import "@fontsource-variable/archivo";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/jetbrains-mono";
import App from "./App";
import "./index.css";

// Sem StrictMode: o double-mount do modo dev reinicializa o xterm e as sessões de
// terminal (integrações imperativas), causando aberturas/fechamentos duplicados.
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
