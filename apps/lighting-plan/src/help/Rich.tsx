// Shows the help text's two marks: `**words**` as bold and `` `K` `` as a key.
import { Fragment } from "react";
import { Kbd } from "@mantine/core";

const mac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);

/** A key's name on the member's computer. */
export const keyName = (key: string) =>
  !mac ? key : key === "Ctrl" ? "⌘" : key === "Alt" ? "Option" : key;

export function Keys({ keys }: { keys: string[] }) {
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      {keys.map((key, index) => (
        <Fragment key={index}>
          {index > 0 && " + "}
          <Kbd size="xs">{keyName(key)}</Kbd>
        </Fragment>
      ))}
    </span>
  );
}

export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, index) =>
        part.startsWith("**") ? (
          <strong key={index}>{part.slice(2, -2)}</strong>
        ) : part.startsWith("`") ? (
          <Kbd key={index} size="xs">
            {keyName(part.slice(1, -1))}
          </Kbd>
        ) : (
          part
        ),
      )}
    </>
  );
}
