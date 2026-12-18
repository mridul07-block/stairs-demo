/** Business rules STAIRS can change. */
export {
  SETTINGS,
  SETTING_KEYS,
  resolveSettings,
  type SettingKey,
  type Settings,
  type SettingValue,
} from './registry';
export { getSettings, loadSettings, saveSetting } from './store';
