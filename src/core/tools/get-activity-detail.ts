// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from "zod";
import type { ToolDef, ToolContext } from "../../tool-registry.js";
import { intervalsClient } from "../intervals-client.js";
import { firstLastFiniteLatLng } from "../../utils/geo.js";

export const getActivityDetailTool: ToolDef = {
  name: "get_activity_detail",
  title: "Get Activity Detail",
  description:
    "Workout scope — single-activity analysis. " +
    "Fetch complete data for a single Intervals.icu activity, including " +
    "power/HR zone distributions (icu_zone_times, icu_hr_zone_times), " +
    "Stryd metrics (the configured LBSS/ILR custom fields), decoupling, and all other fields. " +
    "Set include_latlng=true to also get start_latlng/end_latlng (one extra GPS-track fetch; " +
    "null for indoor activities). " +
    "Use get_activities first to find the activity_id. " +
    "For icu_joules / calories / icu_hrr, read \"Field semantics: energy & HR recovery\" in the " +
    "server instructions first — energy-field null is not zero, and icu_hrr null is " +
    "censored/ambiguous.",
  schema: {
    activity_id: z
      .string()
      .min(1)
      .refine(
        (s) => !/\s/.test(s) && !/[^\x20-\x7E]/.test(s),
        "This looks like an activity name, not an ID. " +
        "Call get_activities first to get the activity_id field (e.g. 'i12345678')."
      )
      .describe(
        "Intervals.icu activity ID — a short alphanumeric string like 'i12345678', " +
        "NOT the activity name. Call get_activities first to obtain IDs."
      ),
    include_latlng: z
      .boolean()
      .optional()
      .describe(
        "When true, add start_latlng / end_latlng ([lat, lng], null for indoor activities). " +
        "Coordinates are not part of the activity object, so this costs one extra fetch of " +
        "the full GPS track (~200-250KB). Default false — omit it unless you need coordinates."
      ),
  },
  handler: async (
    { activity_id, include_latlng }: { activity_id: string; include_latlng?: boolean },
    ctx?: ToolContext,
  ) => {
    const detail = await intervalsClient.getActivityDetail(activity_id, { signal: ctx?.signal });
    if (!include_latlng) return detail;

    const map = await intervalsClient.getActivityMap(activity_id, undefined, { signal: ctx?.signal });
    const endpoints = firstLastFiniteLatLng(map?.latlngs);
    return {
      ...(detail as Record<string, unknown>),
      start_latlng: endpoints?.start ?? null,
      end_latlng: endpoints?.end ?? null,
    };
  },
};
