// A tooltip with a name, its keyboard shortcut and a line on what the thing does.
//
// Don't put one directly inside a Popover.Target or Menu.Target: it doesn't pass their click and
// ref on to the button. Put a Box between them, as the Sheet button does.
import { useState, type ReactNode } from "react";
import { Text, Tooltip } from "@mantine/core";
import { Keys } from "./Rich";

export function Tip({
  label,
  keys,
  help,
  wrap,
  children,
}: {
  label: string;
  /** Keys held together, such as `["Ctrl", "Z"]`. */
  keys?: string[];
  help?: string;
  /**
   * For a picker or a group of controls: wraps them, and hides the tooltip while one of them is
   * in use, so it never covers a list that's open.
   */
  wrap?: boolean;
  /** One element that can take a ref, as Mantine's Tooltip needs, unless `wrap` is set. */
  children: ReactNode;
}) {
  const [using, setUsing] = useState(false);
  return (
    <Tooltip
      disabled={using}
      multiline
      maw={280}
      openDelay={250}
      // Touching a button uses it. Its tooltip would only be left hanging there.
      events={{ hover: true, focus: !wrap, touch: false }}
      label={
        <>
          <Text size="sm" fw={600} span>
            {label}
          </Text>
          {keys && (
            <>
              {"  "}
              <Keys keys={keys} />
            </>
          )}
          {help && (
            <Text size="xs" mt={2}>
              {help}
            </Text>
          )}
        </>
      }
    >
      {wrap ? (
        <div
          style={{ flexShrink: 0 }}
          onFocus={() => setUsing(true)}
          onBlur={() => setUsing(false)}
        >
          {children}
        </div>
      ) : (
        children
      )}
    </Tooltip>
  );
}
