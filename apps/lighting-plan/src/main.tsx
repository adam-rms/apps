import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import { theme } from "./theme";
import App from "./App";
import { SharedPlan } from "./share/SharedPlan";
import { connect } from "./bridge";
import { loadPlanFont } from "./font";

// The plan's own font, so text is the same on screen as in the PDF.
void loadPlanFont();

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
      {/* Opened through a public link, the page shows the shared copy and nothing else. */}
      {adamrms.context.publicLink ? <SharedPlan /> : <App />}
    </MantineProvider>
  </StrictMode>,
);
