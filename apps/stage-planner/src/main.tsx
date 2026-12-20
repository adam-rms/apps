import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./print.css";
import { theme } from "./theme";
import App from "./App";
import { Autosave } from "./components/Autosave";
import { FloorPlanPage } from "./components/FloorPlanPage";
import { connect } from "./bridge";
import { loadProjectPage } from "./store";

// One bundle, two pages: the stage planner on a project, and the floor plan on a location.
const adamrms = await connect();
const onLocation = adamrms.context.record.type === "location";
if (!onLocation) void loadProjectPage();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MantineProvider
      theme={theme}
      forceColorScheme={
        adamrms.context.colourScheme === "dark" ? "dark" : "light"
      }
    >
      <ModalsProvider>
        <Notifications position="top-center" />
        {onLocation ? (
          <FloorPlanPage />
        ) : (
          <>
            <App />
            <Autosave />
          </>
        )}
      </ModalsProvider>
    </MantineProvider>
  </StrictMode>,
);
