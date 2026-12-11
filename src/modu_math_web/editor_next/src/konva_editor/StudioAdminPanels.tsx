import type { StudioSettings } from "../api/studioApi";
import { StudioAssignmentsPanel } from "./StudioAssignmentsPanel";
import { StudioProblemGroupsPanel } from "./StudioProblemGroupsPanel";
import { StudioStoragePanel } from "./StudioStoragePanel";
import { StudioSettingsPanel } from "./StudioSettingsPanel";
import { StudioEditorActivityPanel } from "./StudioEditorActivityPanel";
import { StudioAuditLogPanel } from "./StudioAuditLogPanel";
import { StudioReleaseHistoryPanel } from "./StudioReleaseHistoryPanel";

export default function StudioAdminPanels({
  onSettingsSaved,
}: {
  onSettingsSaved?: (updated: StudioSettings) => void;
}) {
  return <>
    <StudioAssignmentsPanel />
    <StudioProblemGroupsPanel />
    <StudioStoragePanel />
    <StudioEditorActivityPanel />
    <StudioSettingsPanel onSaved={onSettingsSaved} />
    <StudioAuditLogPanel />
    <StudioReleaseHistoryPanel />
  </>;
}
