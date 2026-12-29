import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/onest/wght.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import { NOTEPAD_URL } from "./config.js";

// The notepad was at this address before, so those who installed it as an app start here: take them to it.
if (matchMedia("(display-mode: standalone)").matches) location.replace(NOTEPAD_URL);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
