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
export { hourWords, rangeWords, settingShape, valueWords, type SettingKind } from './describe';
export {
  changeSetting,
  resetSetting,
  rulesList,
  type ChangedRule,
  type RuleGroup,
  type RuleRow,
} from './service';
