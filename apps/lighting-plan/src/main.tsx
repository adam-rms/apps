import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import { theme } from "./theme";
import App from "./App";
import { connect } from "./bridge";

const adamrms = await connect();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MantineProvider
      theme={theme}
      forceColorScheme={
        adamrms.context.colourScheme === "dark" ? "dark" : "light"
      }
    >
      <Notifications position="top-center" />
      <App />
    </MantineProvider>
  </StrictMode>,
);
