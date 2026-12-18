/** Packages, the sessions in them, fees and payments. The only module that writes credit lines. */
export {
  cancelOutcome,
  noShowOutcome,
  packagePrice,
  pricingWarnings,
  type Outcome,
  type PricedType,
} from './rules';
export {
  adjustCredits,
  creditsLeft,
  grantCredits,
  holdCredit,
  lockPackageFor,
  releaseCredit,
  spendCredit,
} from './credits';
export { addFee } from './fees';
export { walletOf, walletsOf, type WalletLine, type WalletPackage } from './queries';
export { adjustSessions, sellPackage, takePayment, waiveFee, type Sold } from './service';
export {
  KIND_NAME,
  PACKAGE_TABS,
  packageBoard,
  type PackageBoard,
  type PackageRow,
  type PackageTab,
} from './board';
export {
  builderServices,
  contentsOf,
  previewType,
  priceList,
  saveType,
  validityWords,
  type BuilderService,
  type ListedType,
  type TypeInput,
  type TypeLine,
} from './catalogue';
