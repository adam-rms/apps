import type { Plan } from "./types";
import { uid } from "./lib/util";

export function emptyPlan(name: string, venueId: string | null = null): Plan {
  return {
    id: uid(),
    name,
    notes: "",
    venueId,
    audience: "top",
    platforms: [],
    rails: [],
    stairs: [],
  };
}
