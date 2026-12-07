// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * MCP server instructions sent to AI clients during initialization.
 * Helps the client understand conventions, cross-tool workflows,
 * and domain-specific context for this server.
 */
export function buildServerInstructions(
  timeZone: string,
  lbssField: string,
  readOnly = false,
): string {
  // Sections that name account-writing tools are omitted in READ_ONLY mode, so
  // the text never refers to a tool the client cannot see.
  const planEdits = readOnly
    ? ""
    : "\n- Event IDs come from get_events; call it before update_event, delete_event, or delete_events. To replace a week of planned training: get_events → delete_events → create_events.";
  const gearLifecycle = readOnly
    ? ""
    : `
## Gear lifecycle & CI inheritance
When the user buys a new shoe, a useful flow is: create_gear (ask for model, purchase date, notes) → list_gear to understand the rotation and spot the lineage (e.g. a Clifton 10 succeeding a Clifton 9 — identifying the predecessor is a naming/context judgment, yours to make, not a lookup). The new shoe has no Critical Impact (CI) history yet, so seed it from the predecessor: estimate_critical_impact with gear_id = the old shoe, window_days spanning that shoe's life, and as_of near its last use gives a lineage CI you can suggest as the starting value and record in the new shoe's notes. If a shoe is being replaced, retire_gear the old one. Around 60 days in, re-calibrate from the new shoe's own runs (estimate_critical_impact with its gear_id). There is no dedicated CI-suggestion tool — this is a conversational workflow over estimate_critical_impact, whose deterministic regression does the math. To persist the values, update_lbss_ci_table writes the per-gear CI table into the LBSS field scripts (dry-run first; it updates the LBSS and Ecc fields together so their CI stays identical). CI is a trajectory, not a constant (one shoe drifted -10 across its life), so prefer recent-window estimates refreshed monthly over a lifetime pool, and remember that applying a new table to past activities is a manual UI re-analysis.
`;
  return `
This server provides access to Intervals.icu training data for a single athlete.

## Key conventions
- Timezone: All dates use the athlete's configured timezone (${timeZone}). Use YYYY-MM-DD format.
- Week boundaries: Monday–Sunday (ISO week).
- Activity IDs: Short alphanumeric strings like "i12345678" — these are NOT activity names. Always obtain IDs from get_activities results before calling other tools.
- Response format: All tool responses return JSON strings.
- Read-only mode: when the server runs with READ_ONLY=true, the account-writing tools are not registered.

## Cross-tool workflow
- Compare planned vs actual training with get_events alongside get_activities.${planEdits}
- The server is not notified of upstream changes. When the user says they re-uploaded a FIT file, changed elevation correction, trimmed, or otherwise edited an activity on Intervals.icu, flush that activity with clear_cache before re-analyzing it, and tell the user you did so. (Changing FTP or CP does not affect streams, so no flush is needed there.)
${gearLifecycle}
## Metrics reference
- When Stryd power data is present, the server surfaces: RSS (Running Stress Score), LBSS (Lower Body Stress Score), ILR (Impact Loading Rate).
- Say "eFTP" or "CP" explicitly; "FTP" alone is ambiguous across devices and methods.
- LBSS-based PMC (CTL/ATL/TSB) is computed server-side via EMA, distinct from Intervals.icu's built-in RSS-based PMC. Tools that return PMC provide both.
- The LBSS and ILR custom-field names are configurable (env LBSS_FIELD / ILR_FIELD; the LBSS aggregation tools also accept a per-call lbss_field). This server reads LBSS from "${lbssField}" by default. To compare against an older or alternative LBSS field, pass lbss_field per-call. If your account uses different custom-field codes, set LBSS_FIELD / ILR_FIELD. Field recipes: https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/LLM-Agent-Recipes

## Field semantics: energy & HR recovery
These fields live on the activity object — get_activity_detail, or get_activities with fields="full" (the default "summary" projection does not include them). The availability figures below are observed on this athlete's history, not a permanent property of the API.
- **null is not zero.** A missing energy value means NOT MEASURED; 0 means measured zero. Never coalesce an energy field with \`?? 0\` (or \`or 0\`) when summing: that silently converts unmeasured workouts into rest days and inflates anything built on top (energy availability, NEAT, daily balance). Carry the null through and say the day is incomplete instead.
- \`icu_joules\` — total mechanical work (joules) from the running power source (Stryd). Its presence is a proxy for "was the pod attached", NOT a property of the activity type, so do not impute it by branching on type: a Run recorded without Stryd and a WeightTraining session are both null for the same reason. Observed null rate ~20% all-time, ~79% recent.
- \`calories\` — kcal as supplied by the source device/platform (here Garmin via GARMIN_CONNECT), not an Intervals.icu energy model. Coverage is much broader (~99.4% non-null observed) and it is usually present on activities where \`icu_joules\` is null, which makes it the wider-coverage energy field. It is metabolic expenditure, not mechanical work — the two are not interchangeable — and the null-is-not-zero rule applies to it as well.
- \`icu_hrr\` — heart-rate recovery object; the scalar is \`icu_hrr.hrr\` (bpm). It is the LARGEST eligible 60-second HR descent anywhere in the recording — eligible meaning the descent starts above a trigger HR — an extreme-value selection, and a DIFFERENT QUANTITY from Apple Health heartRateRecoveryOneMinute (peak HR minus HR exactly one minute after exercise ends), despite both naming a 60-second window. Do not mix the two in one series.
- \`icu_hrr\` is CENSORED: descents under 10 bpm are suppressed and the WHOLE OBJECT becomes null (there is no start_bpm/end_bpm fallback). A null therefore conflates (i) censored poor recovery, (ii) no eligible descent window (walks, weight training), and (iii) not analyzed — the upstream API does not distinguish them and this server does not guess. Dropping nulls from a trend can bias the observed series upward, because censored poor-recovery values are among the omitted cases — but the magnitude and direction of that bias cannot be determined from a null alone; extreme-value selection also makes interval and steady sessions incomparable at equal physiological state.

## Methodology notes: temperature & cardiac decoupling
- **Device \`average_temp\` bias:** On the activity object, \`average_temp\` comes from the recording device's on-body sensor (a foot-mounted Stryd pod — also surfaced as custom stream \`StrydTemp\` — or a wrist watch) and carries a body/foot-heat bias, reading several °C above ambient air temperature. Do not treat \`average_temp\` or \`StrydTemp\` as ambient conditions; use the Open-Meteo weather fields (\`average_weather_temp\` and \`average_feels_like\` when \`has_weather\` is true, surfaced as \`avg_weather_temp\` / \`avg_feels_like\` in \`search_similar_activities\`) for ambient temperature analysis, and use Stryd/device temperature only for relative within-run or run-to-run comparison on the same sensor.
- **Halves-based cardiac decoupling on structured intervals:** Session-wide cardiac decoupling (\`cardiac_decoupling_pct\` and \`cardiac_decoupling_power_pct\` in \`get_activity_streams_summary\`, plus activity-level \`decoupling\`) compares H1 vs H2 efficiency factor (EF) and is designed for **steady continuous runs**. It is **meaningless on structured interval workouts**, where warmup, recovery/rest intervals, unequal work distribution across halves, and cooldown distort H1/H2 EF regardless of true aerobic drift — ignore halves-based decoupling on interval sessions and inspect block splits in \`get_activity_streams_summary\` instead.

## Wellness data: field interpretation
- Subjective fields (sleepQuality, soreness, fatigue, motivation) in Intervals.icu commonly use a 1–4 scale. The direction depends on the logging app — verify yours. (HRV4Training, for example, uses 1 = best, 4 = worst, which is counter-intuitive.)
- Numeric fields follow normal direction (higher = better), e.g. Garmin sleepScore (0–100).
- The \`hrv\` field is rMSSD (ms); \`hrvSDNN\` is a different metric. Pair HRV with restingHR.
`.trim();
}
