const navigationKeys = new Set(['Tab', 'Shift', 'Escape', 'Meta', 'Control', 'Alt']);

export const levelSelectionKey = (key: string) => !navigationKeys.has(key);
