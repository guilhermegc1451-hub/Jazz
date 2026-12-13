import { useCallback } from 'react';
import { readSettings, type JazzSettings } from './jazz-settings';
import { attempt, useStore } from './store';

/** Jazzbit settings from the database (one workspace_settings row), with defaults. */
export function useJazzSettings() {
  const { data, schema, create, update } = useStore();
  const row = data.workspace_settings[0];
  const settings = readSettings(data.workspace_settings);
  const canSave = !schema.missingTables.includes('workspace_settings');
  const save = useCallback(
    (patch: Partial<JazzSettings>) =>
      attempt(() =>
        row
          ? update('workspace_settings', row.id, { data: { ...row.data, ...patch } }, { silent: true })
          : create('workspace_settings', { data: { ...patch } }, { silent: true }),
      ),
    [row, create, update],
  );
  return { settings, save, canSave };
}
