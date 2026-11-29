import baseConfig from '@openconferences/config/eslint';
import { noLegacyConferenceDates } from '@openconferences/config/eslint-legacy-dates';

export default [...baseConfig, noLegacyConferenceDates(['src/conference-runtime.ts'])];
