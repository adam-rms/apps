import { useEffect, useState } from "react";
import { Select } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { searchAssetTypes } from "./calls";
import { assetTypeLabel, type AssetTypeOption } from "./equipment";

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

  const data = found.map((assetType) => ({
    value: assetType.uuid,
    label: assetTypeLabel(assetType),
  }));
  if (value && !data.some((option) => option.value === value))
    data.unshift({ value, label: valueName });
  const chosenLabel = data.find((option) => option.value === value)?.label;

  useEffect(() => {
    let current = true;
    // Choosing an option sets the search to its label, which isn't a search to run.
    searchAssetTypes(
      debounced === valueName || debounced === chosenLabel ? "" : debounced,
    ).then(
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
      onChange={(uuid) =>
        onChange(found.find((assetType) => assetType.uuid === uuid) ?? null)
      }
    />
  );
}
