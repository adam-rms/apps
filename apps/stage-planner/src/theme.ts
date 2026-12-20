import { createTheme, Modal } from "@mantine/core";

export const theme = createTheme({
  primaryColor: "orange",
  primaryShade: 6,
  components: {
    // Mantine's close button has no name of its own, so screen readers can't announce it.
    Modal: Modal.extend({
      defaultProps: { closeButtonProps: { "aria-label": "Close" } },
    }),
  },
});
