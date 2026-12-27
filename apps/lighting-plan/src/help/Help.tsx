// The editor's help: a guide to read and the list of keyboard shortcuts, in a drawer beside the
// drawing so the plan stays in view. It's all in the page's own files, since a page has no
// network to fetch it with.
import { useState } from "react";
import {
  Accordion,
  Drawer,
  List,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
} from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { Keys, Rich } from "./Rich";
import { GUIDE, SHORTCUTS, type GuideSection, type Shortcut } from "./text";
import type { HelpState } from "./useHelp";

const matches = (section: GuideSection, search: string) =>
  [section.title, ...section.body.flat()]
    .join(" ")
    .toLowerCase()
    .includes(search);

function Shortcuts({ title, items }: { title: string; items: Shortcut[] }) {
  return (
    <div>
      <Text fw={600} size="sm" mb={4}>
        {title}
      </Text>
      <Table verticalSpacing={4} withRowBorders={false}>
        <Table.Tbody>
          {items.map((item) => (
            <Table.Tr key={item.does}>
              <Table.Td>{item.does}</Table.Td>
              <Table.Td ta="right">
                {item.keys.map((keys, index) => (
                  <span key={index}>
                    {index > 0 && " or "}
                    <Keys keys={keys} />
                  </span>
                ))}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </div>
  );
}

export function Help({
  help,
  tools,
}: {
  help: HelpState;
  /** The toolbar's tools and their keys, for the shortcuts list. */
  tools: { label: string; key: string }[];
}) {
  const [tab, setTab] = useState<string | null>("guide");
  const [search, setSearch] = useState("");
  const [section, setSection] = useState<string | null>("start");
  const text = search.trim().toLowerCase();
  const found = text ? GUIDE.filter((s) => matches(s, text)) : GUIDE;

  return (
    <Drawer
      opened={help.opened}
      onClose={help.close}
      position="right"
      size={440}
      title="Help"
      closeButtonProps={{ "aria-label": "Close" }}
      // The plan stays in view and in use beside it.
      withOverlay={false}
      closeOnClickOutside={false}
      trapFocus={false}
      lockScroll={false}
      shadow="md"
    >
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List mb="md">
          <Tabs.Tab value="guide">Guide</Tabs.Tab>
          <Tabs.Tab value="shortcuts">Keyboard shortcuts</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="guide">
          <Stack>
            <TextInput
              aria-label="Search the guide"
              placeholder="Search the guide…"
              leftSection={<IconSearch size={16} />}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
            />
            {found.length === 0 && (
              <Text c="dimmed" size="sm">
                Nothing in the guide matches. Try another word, such as bar or
                scale.
              </Text>
            )}
            <Accordion
              // A search that finds one section opens it.
              value={found.length === 1 ? found[0].id : section}
              onChange={setSection}
            >
              {found.map((s) => (
                <Accordion.Item key={s.id} value={s.id}>
                  <Accordion.Control>{s.title}</Accordion.Control>
                  <Accordion.Panel>
                    <Stack gap="xs">
                      {s.body.map((block, index) =>
                        typeof block === "string" ? (
                          <Text key={index} size="sm">
                            <Rich text={block} />
                          </Text>
                        ) : (
                          <List
                            key={index}
                            type="ordered"
                            size="sm"
                            spacing={4}
                          >
                            {block.map((step) => (
                              <List.Item key={step}>
                                <Rich text={step} />
                              </List.Item>
                            ))}
                          </List>
                        ),
                      )}
                    </Stack>
                  </Accordion.Panel>
                </Accordion.Item>
              ))}
            </Accordion>
            <Switch
              label="Show hints over the drawing"
              description="A line about the tool you're using, at the bottom of the plan."
              checked={help.hints}
              onChange={(e) => help.setHints(e.currentTarget.checked)}
            />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="shortcuts">
          <Stack>
            <Shortcuts
              title="Tools"
              items={tools.map((tool) => ({
                does: tool.label,
                keys: [[tool.key]],
              }))}
            />
            {SHORTCUTS.map((group) => (
              <Shortcuts key={group.title} {...group} />
            ))}
          </Stack>
        </Tabs.Panel>
      </Tabs>
    </Drawer>
  );
}
