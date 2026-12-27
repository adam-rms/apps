import { useEffect, useState } from "react";
import { Select } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { searchAssetTypes } from "./calls";
import type { AssetTypeOption } from "./equipment";

/** An asset type's name with its manufacturer in front, unless the name already starts with it. */
const labelOf = ({ name, manufacturerName }: AssetTypeOption) =>
  manufacturerName &&
  !name.toLowerCase().startsWith(manufacturerName.toLowerCase())
    ? `${manufacturerName} ${name}`
    : name;

/**
 * Chooses which of the organisation's asset types a fixture type is. It searches as the member
 * types, so an organisation with thousands of asset types never loads them all.
 */
export function AssetTypeSelect({
  value,
  valueName,
  onChange,
  disabled,
}: {
  /** The asset type chosen now, by UUID. */
  value: string | null;
  /** What to show for it until a search finds it, such as the fixture type's name. */
  valueName: string;
  onChange: (assetType: AssetTypeOption | null) => void;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [debounced] = useDebouncedValue(search, 250);
  const [found, setFound] = useState<AssetTypeOption[]>([]);
  const [failed, setFailed] = useState(false);
  /** What the chosen asset type is shown as, kept so it stays the same once it's no longer found. */
  const [chosenLabel, setChosenLabel] = useState(valueName);
  // The asset type's own name, once whoever shows this has read it.
  useEffect(() => setChosenLabel(valueName), [valueName]);
  const shown = found.find((assetType) => assetType.uuid === value);
  const valueLabel = shown ? labelOf(shown) : chosenLabel;

  useEffect(() => {
    let current = true;
    // Choosing an option sets the search to its label, which isn't a search to run.
    searchAssetTypes(debounced === valueLabel ? "" : debounced).then(
      (assetTypes) => {
        if (current) {
          setFound(assetTypes);
          setFailed(false);
        }
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [debounced]);

  const data = found.map((assetType) => ({
    value: assetType.uuid,
    label: labelOf(assetType),
  }));
  if (value && !shown) data.unshift({ value, label: valueLabel });

  return (
    <Select
      aria-label="Asset type"
      placeholder="Search asset types…"
      searchable
      clearable
      disabled={disabled}
      data={data}
      value={value}
      searchValue={search}
      onSearchChange={setSearch}
      // The search already ran in AdamRMS.
      filter={({ options }) => options}
      error={failed ? "Couldn't load asset types. Try again." : undefined}
      nothingFoundMessage="No asset types found."
      onChange={(uuid) => {
        const assetType = found.find((option) => option.uuid === uuid) ?? null;
        if (assetType) setChosenLabel(labelOf(assetType));
        onChange(assetType);
      }}
    />
  );
}
