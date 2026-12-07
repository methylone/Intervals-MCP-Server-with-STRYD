English | [日本語](hrv4training-intervals-icu-setup-log-ja.md)

# HRV4Training ↔ Intervals.icu Setup Log (Summary)

## Goals

- Import **morning fixed-point measurements (HRV4Training)** into Intervals.icu
- Separate data responsibilities cleanly so metrics do not overlap or mix with 24/7 Garmin data
- Establish a clean data pipeline suitable for ultramarathon weekly summaries

---

## Starting Setup (Available Data Sources)

- **Garmin Watch** (worn 24/7)
  - RHR / HRV / Sleep (Sleep Time and Sleep Score)
- **HRV4Training** (morning fixed-point measurement)
  - RHR / HRV / Subjective metrics
- **Sleep Cycle / Apple Health** (under consideration)
  - Sleep analysis

---

## Final Architecture (Data Responsibilities)

| Source | Metrics Imported | Notes |
| --- | --- | --- |
| **Garmin (24/7 wear)** | Sleep Time, Sleep Score (when available) | Dedicated to sleep data |
| **HRV4Training (morning fixed-point)** | RHR, HRV (rMSSD; SDNN if needed), Motivation, Mood, Soreness, Fatigue | Dedicated to morning recovery and readiness metrics |
| **Garmin / Strava (workouts)** | Activity logs (runs, rides, etc.) | Keep existing sync (do not import workouts via HRV4Training) |

---

## 1. Investigating the Import Method

### Key Findings

- HRV4Training connects to Intervals.icu **via Dropbox**
- Intervals.icu imports the data as **Wellness data** (not as workouts)
- Because Garmin also pushes Wellness data (RHR, HRV, etc.), metric overlap is easy to trigger without an explicit data-ownership plan

### Note

- The free Dropbox Basic tier (**2 GB**) is more than enough for HRV4Training CSV exports

---

## 2. Connecting HRV4Training to Dropbox (First Gotcha)

### Symptoms

- Linking Dropbox inside the HRV4Training app appeared not to sync, or the checkbox reset
- No files appeared in Dropbox

### Root Cause

- **"Linking Dropbox" only handles authentication**
- **"Sending data" is a separate Export action**
- Sync is not continuous/automatic — you must explicitly run **`Export Data > Dropbox`** inside HRV4Training

### Resolution

1. Re-check the Dropbox connection settings in HRV4Training
2. Log out of Dropbox and log back in if needed
3. Run **`Export Data > Dropbox`**
4. Confirm that the CSV file appears in Dropbox (typically under `Apps/HRV4Training`)

### Note

- **You do not need to create the Dropbox folder manually**
- HRV4Training uses a Dropbox App folder, so `Apps/HRV4Training` is created automatically

---

## 3. Configuring Intervals.icu (Dropbox / HRV4Training File)

### Steps

1. Open **Dropbox settings** in Intervals.icu
2. Add an **HRV4Training file import** configuration
3. Select the target CSV file and start the import

### Watch Out For

- If `First day to import` is set too recently, historical data may not be imported
- Adjust the start date as needed

---

## 4. Selecting Which Metrics to Import from HRV4Training

### Where to Configure

- Inside Intervals.icu's Dropbox settings, open the HRV4Training file settings dialog and click the **pencil icon (✏️)** to the right of the field list

### Enabled Metrics (ON)

- ✅ RHR
- ✅ HRV (primarily rMSSD)
- ✅ Motivation
- ✅ Mood
- ✅ Soreness
- ✅ Fatigue

### Disabled / Deferred Metrics (OFF, to avoid overlap)

- ❌ Sleep Time (sourced from Garmin)
- ❌ Sleep Quality (prefer Garmin)
- Optional items to disable as needed:
  - ❌ SDNN
  - ❌ VO2max
  - ❌ Other subjective fields

---

## 5. Cleaning Up Mixed Garmin RHR / HRV Data

### Symptom

- After importing RHR / HRV from HRV4Training, **Garmin-sourced RHR / HRV values were already mixed in**

### Cleanup Steps

1. **Disable Garmin Wellness import in Intervals.icu first**
   - If you skip this step, deleted values will be re-imported on the next sync
2. **Download the Wellness CSV** from Intervals.icu
3. Edit the CSV and enter **`-1`** in the cells you want to clear for Garmin-sourced columns
   - Example target columns: `hrv`, `resting_hr`
   - *Note: leaving a cell blank does not delete the existing value*
4. **Re-upload the edited CSV**
5. Re-export / re-import HRV4Training data if needed

### Result

- Garmin-sourced RHR / HRV entries were cleanly removed
- Morning RHR / HRV data is now unified under HRV4Training

---

## 6. Does HRV4Training's Strava Integration Push Duplicate Workouts?

### Concern

- HRV4Training is connected to Strava — could its workout data leak into Intervals.icu and cause duplicates?

### Conclusion

- **No issue in practice**
- The HRV4Training → Dropbox → Intervals.icu pipeline is a **Wellness-only import path** and **does not import workout activities** (only recovery and subjective wellness metrics)
- Continue managing workout sync through Garmin / Strava, and use HRV4Training solely for morning wellness data

---

## 7. Designing the Sleep Data Source (Garmin vs. Sleep Cycle)

### Options Considered

- Using Sleep Cycle and routing it into Intervals.icu via Apple Health (using bridge apps such as HealthFit, Health Sync, or BreakAway)
- However, this adds complexity and Sleep Quality mapping tends to be less consistent

### Final Decision

- **Use Garmin for sleep data imported into Intervals.icu**
  - Simplest setup when wearing a Garmin watch 24/7
  - Handled directly by the native Garmin → Intervals.icu integration
- **Keep Sleep Cycle for personal review and supplementary sleep analysis**

---

## Final Setup Overview

### Data Flowing into Intervals.icu

- **Garmin (Wellness):** Sleep Time, Sleep Score (when available)
- **HRV4Training (via Dropbox):** RHR, HRV (rMSSD), Motivation, Mood, Soreness, Fatigue
- **Garmin / Strava (Workouts):** Activity logs (runs, rides, etc.)

---

## Daily Workflow

1. Take your morning measurement in **HRV4Training**
2. Run **`Export Data > Dropbox`** in HRV4Training
3. Let Intervals.icu pull the updated file automatically via Dropbox integration
4. Check the Intervals.icu Wellness view to confirm RHR, HRV, and subjective metrics updated
5. Keep wearing Garmin 24/7 so Sleep Time and Sleep Score sync automatically

---

## Operational Notes

- **Do not import the same metric from both Garmin and HRV4Training**
  - For example, standardize on HRV4Training for RHR and HRV
- **HRV4Training requires an explicit Export**
  - Authenticating Dropbox alone does not push data
- **Anomalous CSV values (e.g., `VO2max = 0`) can trigger import errors**
  - Turn off any unused or noisy fields in the import settings as needed

---

## Next Steps (Optional)

- Finalize the **minimal monitoring metric set for ultramarathon preparation** based on the Intervals.icu Wellness view
  - Example set: HRV (rMSSD), RHR, Motivation, Mood, Soreness, Fatigue, Sleep Time, Sleep Score
- Design how to feed and display these metrics in a weekly summary (e.g., Google Apps Script / spreadsheet)
