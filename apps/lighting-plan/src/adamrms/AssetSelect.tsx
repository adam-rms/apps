import { useEffect, useState } from "react";
import { Select } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { searchAssets, type AssetOption } from "./calls";

/**
 * Chooses the one asset a fixture is, from its fixture type's asset type, by asset ID. Faults are
 * shown for fixtures that have one.
 */
export function AssetSelect({
  assetTypeUuid,
  value,
  onChange,
  disabled,
}: {
  assetTypeUuid: string;
  /** The asset chosen now, by UUID. */
  value: string | null;
  onChange: (assetUuid: string | null) => void;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [debounced] = useDebouncedValue(search, 250);
  const [found, setFound] = useState<AssetOption[]>([]);
  const [failed, setFailed] = useState(false);
  const chosen = found.find((asset) => asset.uuid === value);

  useEffect(() => {
    let current = true;
    searchAssets(
      assetTypeUuid,
      debounced === chosen?.primaryID ? "" : debounced,
    ).then(
      (assets) => {
        if (current) {
          setFound(assets);
          setFailed(false);
        }
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [assetTypeUuid, debounced]);

  const data = found.map((asset) => ({
    value: asset.uuid,
    label: asset.primaryID,
  }));
  // Chosen, but not among the first 50: keep it chosen.
  if (value && !chosen) data.unshift({ value, label: "Chosen asset" });

  return (
    <Select
      aria-label="Asset"
      placeholder="Search by asset ID…"
      searchable
      clearable
      disabled={disabled}
      data={data}
      value={value}
      searchValue={search}
      onSearchChange={setSearch}
      filter={({ options }) => options}
      error={failed ? "Couldn't load assets. Try again." : undefined}
      nothingFoundMessage="No assets found."
      onChange={onChange}
    />
  );
}
